/**
 * Social posts an owner picks by link, server side. Rules come from _shared/socialLinks.ts. Two entry points:
 * checkLink (what a pasted link is, and whether it can be shown) and saveLink (add it, or update the one already
 * there). Nothing from Facebook or Instagram is fetched, copied or stored: Instagram is asked only whether a post
 * exists (Meta's link check), Facebook is checked by the link's shape. YouTube goes through the official Data API,
 * metered like every other YouTube call. These posts never go near the writer, illustrator, Autopilot or credits.
 */
import {
  LINKS, instagramVerdict, shareHop, parseSocialLink, showUntil, daysLeftChoice, editPickedLink, type LinkPlatform, type ParsedLink,
} from "../../supabase/functions/_shared/socialLinks.ts";
import type { LinkCheck, LinkSave } from "./socialLinks";
import { feedEnabled, lookupVideo, type Fixture } from "./social.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;
const AGENT = "CuratrBot/1.0 (+https://curatr.pro; legal@curatr.pro)";
const META = "https://graph.facebook.com/v25.0";

/** Canned answers for tests: nothing is fetched or recorded. */
export interface LinkFixture { youtube?: Fixture; instagram?: { status: number; body: unknown }; hops?: Record<string, { status: number; location: string | null }> }

async function admin(): Promise<Admin> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function record(db: Admin, topicId: string, operation: string, status: number) {
  try {
    await db.from("api_usage").insert({
      service_name: "meta", operation, outcome: status === 200 || status === 400 || (status >= 300 && status < 400) ? "ok" : status === 429 ? "refused" : "failed",
      quota_units: 0, tokens_used: 0, cost_usd: 0, credits: 0, topic_id: topicId, source_id: null,
    });
  } catch { /* a missing record must never break the check */ }
}

/** Does Instagram say this post exists? Unknown (their trouble or ours) is never treated as gone. */
async function instagramExists(db: Admin, topicId: string, url: string, fixture?: LinkFixture): Promise<"ok" | "gone" | "unknown"> {
  if (fixture) return fixture.instagram ? instagramVerdict(fixture.instagram.status, fixture.instagram.body) : "unknown";
  let status = 0; let body: unknown = null;
  try {
    const res = await fetch(`${META}/instagram_oembed?${new URLSearchParams({ url, omitscript: "true" })}`, { headers: { Accept: "application/json", "User-Agent": AGENT }, signal: AbortSignal.timeout(12_000) });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch { /* unknown */ }
  await record(db, topicId, "instagram_oembed", status);
  return instagramVerdict(status, body);
}

/**
 * An owner's Facebook share link, followed to the post it leads to (the exception recorded in _shared/socialLinks.ts).
 * One plain request per hop, named as CuratrBot, no retries; only the redirect's address is read, never the page.
 * Every hop is re-checked against the allowed hosts. Null: ask the owner for the full link.
 */
async function resolveShare(db: Admin, topicId: string, start: string, fixture?: LinkFixture): Promise<Extract<ParsedLink, { state: "ok" }> | null> {
  let at = start;
  for (let hop = 0; hop < LINKS.maxHops; hop++) {
    if (parseSocialLink(at)?.state !== "share") return null;
    let status = 0; let location: string | null = null;
    if (fixture) { const f = fixture.hops?.[at]; status = f?.status ?? 0; location = f?.location ?? null; }
    else {
      try {
        const res = await fetch(at, { redirect: "manual", headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(10_000) });
        status = res.status; location = res.headers.get("location");
        void res.body?.cancel();
      } catch { /* ask for the full link */ }
      await record(db, topicId, "share_resolve", status);
    }
    const step = shareHop(status, location, at);
    if (!step) return null;
    if ("post" in step) return step.post;
    at = step.next;
  }
  return null;
}

/**
 * What a pasted link is and whether it can go in this feed. Reads nothing from Facebook or Instagram pages.
 * `ownerPress` is set only by the Add a story button's own server function; nothing scheduled may set it.
 */
export async function checkLink(topicId: string, input: string, fixture?: LinkFixture, opts: { ownerPress?: boolean } = {}): Promise<LinkCheck> {
  let parsed = parseSocialLink(input);
  if (!parsed) return { ok: false, reason: "not_social" };
  const platform: LinkPlatform = parsed.platform;
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, reason: "off", platform };
  if (parsed.state === "unsupported") return { ok: false, reason: "unsupported", platform };
  if (parsed.state === "share") {
    // Followed only for Facebook, and only when the feed's manager has just pressed the button in Add a story.
    if (!LINKS.resolveShareLinks || !opts.ownerPress || platform !== "facebook") return { ok: false, reason: "full_link", platform };
    const r = await resolveShare(db, topicId, parsed.url, fixture);
    if (!r) return { ok: false, reason: "full_link", platform };
    parsed = r;
  }
  let headline = ""; let postedBy = parsed.postedBy ?? ""; let thumbnail: string | null = null;
  if (parsed.platform === "youtube") {
    const v = await lookupVideo(db, topicId, parsed.externalId, fixture?.youtube);
    if (v.state === "gone") return { ok: false, reason: "not_found", platform };
    if (v.state !== "ok") return { ok: false, reason: v.state, platform };
    headline = v.title.slice(0, LINKS.headlineMax); postedBy = v.channel.slice(0, LINKS.postedByMax); thumbnail = v.thumbnail;
  } else if (parsed.platform === "instagram") {
    if ((await instagramExists(db, topicId, parsed.url, fixture)) === "gone") return { ok: false, reason: "not_found", platform };
  }
  const now = Date.now();
  const { data: row } = await db.from("social_links").select("headline, posted_by, show_until, status")
    .eq("topic_id", topicId).eq("platform", parsed.platform).eq("external_id", parsed.externalId).maybeSingle();
  const showing = row && row.status === "live" && Date.parse(row.show_until) > now;
  return {
    ok: true, platform: parsed.platform, kind: parsed.kind, url: parsed.url, externalId: parsed.externalId, postedBy, headline, thumbnail,
    existing: showing ? { headline: row.headline, postedBy: row.posted_by, days: daysLeftChoice(row.show_until, now) } : null,
  };
}

/**
 * Add a picked post, or update the one already on this feed (headline, posted by, and a fresh end date).
 * The link is checked again here; nothing the browser sends about the post is trusted except the owner's own words.
 */
export async function saveLink(topicId: string, userId: string | null, o: { input: string; headline: string; postedBy: string; days: number; edit?: { id: string; changeDays: boolean } }, fixture?: LinkFixture): Promise<LinkSave> {
  const headline = o.headline.replace(/\s+/g, " ").trim();
  const postedBy = o.postedBy.replace(/\s+/g, " ").trim();
  if (!headline || headline.length > LINKS.headlineMax || !postedBy || postedBy.length > LINKS.postedByMax) return { ok: false, reason: "fields" };
  const db = await admin();
  const now = Date.now();
  if (o.edit) {
    // An edit is scoped to this feed's own live post. It never asks a platform to look the link up again.
    const { data: current } = await db.from("social_links").select("*").eq("id", o.edit.id).eq("topic_id", topicId)
      .eq("status", "live").gt("show_until", new Date(now).toISOString()).maybeSingle();
    const parsed = parseSocialLink(o.input);
    if (!current || parsed?.state !== "ok" || parsed.platform !== current.platform || parsed.externalId !== current.external_id) return { ok: false, reason: "failed" };
    const edited = editPickedLink(current, { headline, postedBy, days: o.days, changeDays: o.edit.changeDays }, now);
    const { error } = await db.from("social_links").update({ headline: edited.headline, posted_by: edited.posted_by, show_until: edited.show_until })
      .eq("id", current.id).eq("topic_id", topicId).eq("status", "live");
    return error ? { ok: false, reason: "failed" } : { ok: true, updated: true };
  }
  const c = await checkLink(topicId, o.input, fixture);
  if (!c.ok) return c.platform ? { ok: false, reason: c.reason, platform: c.platform } : { ok: false, reason: c.reason };
  const { data: before } = await db.from("social_links").select("id").eq("topic_id", topicId).eq("platform", c.platform).eq("external_id", c.externalId).maybeSingle();
  const { error } = await db.from("social_links").upsert({
    topic_id: topicId, platform: c.platform, url: c.url, external_id: c.externalId, kind: c.kind, headline, posted_by: postedBy,
    // YouTube's own title and thumbnail are fetched afresh on every add and dropped when the link leaves the feed.
    yt_title: c.platform === "youtube" ? c.headline || null : null, yt_thumbnail_url: c.platform === "youtube" ? c.thumbnail : null,
    show_until: showUntil(c.platform, o.days, now), status: "live", added_by: userId, added_at: new Date(now).toISOString(),
    last_checked_at: new Date(now).toISOString(), reported_at: null, report_count: 0,
  }, { onConflict: "topic_id,platform,external_id" });
  if (error) return { ok: false, reason: "failed" };
  return { ok: true, updated: !!before };
}

/** Housekeeping, run with the hourly check: nothing from YouTube is held once a link's time is up or it is removed. */
export async function tidyLinks(now = Date.now()): Promise<{ cleared: number }> {
  const db = await admin();
  const { data } = await db.from("social_links").update({ yt_title: null, yt_thumbnail_url: null })
    .eq("platform", "youtube").or(`status.eq.removed,show_until.lt.${new Date(now).toISOString()}`)
    .or("yt_title.not.is.null,yt_thumbnail_url.not.is.null").select("id");
  return { cleared: (data ?? []).length };
}
