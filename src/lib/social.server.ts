/**
 * Social sources, server side: reading YouTube Shorts through the official Data API, storing them for
 * the Desk, and the daily expiry. One entry point per job (addChannel, gatherFeed, sweep); rules come
 * from _shared/socialSources.ts. Every API call is recorded in api_usage with its feed, channel and
 * quota units. Never fetches /feeds/videos.xml and never downloads video.
 */
import { FEATURES } from "../../supabase/functions/_shared/parked-features.ts";
import {
  SOCIAL, YOUTUBE_QUOTA, availability, channelIdFromHtml, channelUrl, listedShorts, parseChannelInput, pickNewShorts, quotaDayStart,
  shortUrl, shortsPlaylistId, videoStates, type ChannelInput,
  SUGGEST, rankSuggestions, searchedChannels, shownSuggestions, suggestCandidates, suggestLocale, suggestMaxUnits, suggestQueries,
  suggestionFor, suggestionsFresh, type ChannelCandidate, type ChannelSuggestion, type SuggestFeed,
} from "../../supabase/functions/_shared/socialSources.ts";
import { dueForScheduledRead, rhythmAfterRead } from "../../supabase/functions/_shared/sourceRhythm.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;
const API = "https://www.googleapis.com/youtube/v3";
const DAY = 86_400_000;

export interface Fixture { playlistItems?: unknown; videos?: unknown; channels?: unknown; search?: unknown }
interface Meter { topicId: string; sourceId: string | null }
interface ApiResult { ok: boolean; status: number; body: unknown; reason: string | null }
type Method = "playlistItems" | "videos" | "channels" | "search";

const apiKey = () => process.env["YOUTUBE_API_KEY"] || null;

async function admin(): Promise<Admin> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** One Data API call, recorded with its quota units. With a fixture nothing is fetched or recorded. */
async function call(db: Admin, key: string | null, method: Method, params: Record<string, string>, meter: Meter, fixture?: Fixture): Promise<ApiResult> {
  if (fixture) {
    const body = fixture[method];
    return body === undefined ? { ok: false, status: 404, body: null, reason: "notFound" } : { ok: true, status: 200, body, reason: null };
  }
  if (!key) return { ok: false, status: 0, body: null, reason: "no_key" };
  let status = 0; let body: unknown = null;
  try {
    const res = await fetch(`${API}/${method}?${new URLSearchParams({ ...params, key })}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch { /* recorded as failed below */ }
  const reason = status === 200 ? null : String((body as { error?: { errors?: { reason?: string }[] } } | null)?.error?.errors?.[0]?.reason ?? (status ? `http_${status}` : "network"));
  const quiet = status === 200 || status === 404;
  try {
    await db.from("api_usage").insert({
      service_name: "youtube", operation: `${method}.list`, outcome: quiet ? "ok" : status === 403 || status === 429 ? "refused" : "failed",
      quota_units: method === "search" ? YOUTUBE_QUOTA.searchUnits : YOUTUBE_QUOTA.unitsPerCall, tokens_used: 0, cost_usd: 0, credits: 0, topic_id: meter.topicId, source_id: meter.sourceId,
    });
  } catch { /* a missing record must never break the read */ }
  return { ok: status === 200, status, body, reason };
}

/** Units used since YouTube's quota day began. */
export async function unitsToday(db: Admin, now: number): Promise<{ calls: number; units: number }> {
  const { data } = await db.from("api_usage").select("quota_units").eq("service_name", "youtube").eq("is_test", false)
    .gte("created_at", new Date(quotaDayStart(now)).toISOString()).limit(20_000);
  const rows = (data ?? []) as { quota_units: number | null }[];
  return { calls: rows.length, units: rows.reduce((n, r) => n + (r.quota_units ?? 0), 0) };
}

/** Same rule as can_manage_topic: the feed's creator, an admin, or agency staff for that feed. */
export async function userManagesFeed(db: Admin, userId: string, topicId: string): Promise<boolean> {
  const { data: t } = await db.from("topics").select("created_by").eq("id", topicId).maybeSingle();
  if (!t) return false;
  if (t.created_by === userId) return true;
  const { data: role } = await db.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "superadmin"]).limit(1).maybeSingle();
  if (role) return true;
  const { data: af } = await db.from("agency_feeds").select("agency_id").eq("topic_id", topicId).maybeSingle();
  if (!af) return false;
  const { data: m } = await db.from("agency_members").select("user_id").eq("agency_id", af.agency_id).eq("user_id", userId).maybeSingle();
  if (!m) return false;
  const { data: on } = await db.rpc("agencies_enabled");
  return on === true;
}

export async function feedEnabled(db: Admin, topicId: string): Promise<boolean> {
  if (!FEATURES.socialSources) return false;
  const { data } = await db.from("topics").select("social_sources_enabled, is_archived").eq("id", topicId).maybeSingle();
  return data?.social_sources_enabled === true && data?.is_archived !== true;
}

export type VideoLookup = { state: "ok"; title: string; channel: string; thumbnail: string | null } | { state: "gone" | "no_key" | "quota" | "failed" };
/** One video's public details for a link an owner picked (1 unit, metered against the feed). Gone = missing, private or not embeddable. */
export async function lookupVideo(db: Admin, topicId: string, videoId: string, fixture?: Fixture): Promise<VideoLookup> {
  const key = apiKey();
  if (!key && !fixture) return { state: "no_key" };
  if (!fixture && (await unitsToday(db, Date.now())).units + YOUTUBE_QUOTA.unitsPerCall > YOUTUBE_QUOTA.dailyAllowance) return { state: "quota" };
  const res = await call(db, key, "videos", { part: "snippet,status", id: videoId }, { topicId, sourceId: null }, fixture);
  if (!res.ok) return { state: res.reason && OURS.has(res.reason) ? "quota" : "failed" };
  const v = videoStates(res.body).get(videoId);
  if (!v?.ok || !v.title) return { state: "gone" };
  const items = (res.body as { items?: { snippet?: { channelTitle?: unknown } }[] } | null)?.items;
  const channel = items?.[0]?.snippet?.channelTitle;
  return { state: "ok", title: v.title, channel: typeof channel === "string" ? channel.trim() : "", thumbnail: v.thumbnail };
}

interface Channel { id: string; name: string; handle: string | null }

/** The channel behind what the owner pasted: the Data API when the key is set, else the channel's own public page. */
async function resolveChannel(db: Admin, key: string | null, input: ChannelInput, meter: Meter, fixture?: Fixture): Promise<Channel | null> {
  if ((key || fixture) && !("pageUrl" in input)) {
    const by: Record<string, string> = "channelId" in input ? { id: input.channelId } : "handle" in input ? { forHandle: input.handle } : { forUsername: input.username };
    const res = await call(db, key, "channels", { part: "snippet", ...by }, meter, fixture);
    const item = (res.body as { items?: { id?: string; snippet?: { title?: string; customUrl?: string } }[] } | null)?.items?.[0];
    if (res.ok && item?.id) return { id: item.id, name: item.snippet?.title?.trim() || item.id, handle: item.snippet?.customUrl ?? ("handle" in input ? input.handle : null) };
    if (res.ok) return null;
  }
  const page = "pageUrl" in input ? input.pageUrl : "channelId" in input ? channelUrl(input.channelId) : "handle" in input ? `https://www.youtube.com/${input.handle}` : `https://www.youtube.com/user/${encodeURIComponent(input.username)}`;
  try {
    const res = await fetch(page, { headers: { "User-Agent": "Mozilla/5.0 (compatible; CuratrBot/1.0; +https://curatr.pro)", Accept: "text/html" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok || !/(^|\.)youtube\.com$/.test(new URL(res.url).hostname)) return null;
    const html = await res.text();
    const id = channelIdFromHtml(html);
    if (!id) return null;
    const title = /<meta property="og:title" content="([^"]+)"/.exec(html)?.[1];
    return { id, name: (title ?? id).replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim(), handle: "handle" in input ? input.handle : null };
  } catch { return null; }
}

interface SourceRow {
  id: string; topic_id: string; platform: string; account_id: string; account_name: string;
  quiet_reads: number; last_new_at: string | null; next_check_after: string | null; failed_reads: number;
}
export interface ReadResult { sourceId: string; outcome: "new" | "quiet" | "failed" | "skipped"; added: number; reason?: string }

/** Our own problems (no key, bad key, allowance used up) are never held against the channel. */
const OURS = new Set(["no_key", "quotaExceeded", "dailyLimitExceeded", "keyInvalid", "accessNotConfigured", "forbidden", "rateLimitExceeded"]);

/** One read of one channel: list its Shorts, add the new ones to the pool, update its rhythm. */
export async function readSource(db: Admin, key: string | null, src: SourceRow, o: { manual: boolean; now: number; fixture?: Fixture }): Promise<ReadResult> {
  const meter = { topicId: src.topic_id, sourceId: src.id };
  const failed = async (reason: string): Promise<ReadResult> => {
    if (OURS.has(reason)) return { sourceId: src.id, outcome: "skipped", added: 0, reason };
    await db.from("social_sources").update({ failed_reads: src.failed_reads + 1, last_error: reason.slice(0, 80), last_checked_at: new Date(o.now).toISOString() }).eq("id", src.id);
    return { sourceId: src.id, outcome: "failed", added: 0, reason };
  };
  const list = await call(db, key, "playlistItems", { part: "snippet,contentDetails", playlistId: shortsPlaylistId(src.account_id), maxResults: "15" }, meter, o.fixture);
  // A channel with no Shorts has no Shorts list: that is quiet, not a failure.
  if (!list.ok && list.status !== 404) return failed(list.reason ?? "read_failed");
  const listed = list.ok ? listedShorts(list.body) : [];
  const ids = listed.map((l) => l.id);
  const { data: knownRows } = ids.length
    ? await db.from("social_items").select("external_id").eq("topic_id", src.topic_id).eq("platform", src.platform).in("external_id", ids)
    : { data: [] };
  const known = new Set<string>(((knownRows ?? []) as { external_id: string }[]).map((r) => r.external_id));
  const picks = pickNewShorts(listed, known, o.now);
  let added = 0;
  if (picks.length) {
    const vids = await call(db, key, "videos", { part: "snippet,status", id: picks.map((p) => p.id).join(",") }, meter, o.fixture);
    if (!vids.ok) return failed(vids.reason ?? "read_failed");
    const states = videoStates(vids.body);
    const rows = picks.filter((p) => states.get(p.id)?.ok).map((p) => {
      const v = states.get(p.id)!;
      return {
        topic_id: src.topic_id, source_id: src.id, platform: src.platform, external_id: p.id, account_id: src.account_id,
        account_name: p.channelTitle ?? src.account_name, title: (v.title || p.title || "Untitled").slice(0, 300), url: shortUrl(p.id),
        thumbnail_url: v.thumbnail ?? p.thumbnail, published_at: p.publishedAt, tags: v.tags, linked_url: v.linkedUrl, status: "pool",
      };
    });
    if (rows.length) {
      const { data: saved, error } = await db.from("social_items").upsert(rows, { onConflict: "topic_id,platform,external_id", ignoreDuplicates: true }).select("id");
      if (error) return failed("store_failed");
      added = (saved ?? []).length;
    }
  }
  const rhythm = rhythmAfterRead(src, added > 0 ? "new" : "quiet", !o.manual, o.now);
  await db.from("social_sources").update({
    ...rhythm, failed_reads: 0, last_error: null, last_checked_at: new Date(o.now).toISOString(), account_name: listed[0]?.channelTitle ?? src.account_name,
  }).eq("id", src.id);
  return { sourceId: src.id, outcome: added > 0 ? "new" : "quiet", added };
}

export type AddResult = { ok: true; name: string; added: number; waitingForKey: boolean } | { ok: false; reason: "off" | "not_channel" | "not_found" | "failed" };

/** Follow a channel on one feed, then read it once. */
export async function addChannel(topicId: string, input: string, userId: string | null, fixture?: Fixture): Promise<AddResult> {
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, reason: "off" };
  const parsed = parseChannelInput(input);
  if (!parsed) return { ok: false, reason: "not_channel" };
  const key = apiKey();
  const channel = await resolveChannel(db, key, parsed, { topicId, sourceId: null }, fixture);
  if (!channel) return { ok: false, reason: "not_found" };
  const { data: row, error } = await db.from("social_sources").upsert({
    topic_id: topicId, platform: "youtube", account_id: channel.id, account_name: channel.name, handle: channel.handle,
    url: channel.handle ? `https://www.youtube.com/${channel.handle.startsWith("@") ? channel.handle : `@${channel.handle}`}` : channelUrl(channel.id),
    is_active: true, added_by: userId,
  }, { onConflict: "topic_id,platform,account_id" }).select("id, topic_id, platform, account_id, account_name, quiet_reads, last_new_at, next_check_after, failed_reads").single();
  if (error || !row) return { ok: false, reason: "failed" };
  const read = await readSource(db, key, row as SourceRow, { manual: true, now: Date.now(), ...(fixture ? { fixture } : {}) });
  return { ok: true, name: channel.name, added: read.added, waitingForKey: read.reason === "no_key" };
}

/** The owner's Gather for one feed: every followed channel, straight away. */
export async function gatherFeed(topicId: string, fixture?: Fixture): Promise<{ ok: boolean; read: number; added: number; reason?: string }> {
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, read: 0, added: 0, reason: "off" };
  const key = apiKey();
  if (!key && !fixture) return { ok: false, read: 0, added: 0, reason: "no_key" };
  const { data } = await db.from("social_sources").select("id, topic_id, platform, account_id, account_name, quiet_reads, last_new_at, next_check_after, failed_reads")
    .eq("topic_id", topicId).eq("platform", "youtube").eq("is_active", true).limit(100);
  let added = 0; let read = 0;
  for (const src of (data ?? []) as SourceRow[]) {
    const r = await readSource(db, key, src, { manual: true, now: Date.now(), ...(fixture ? { fixture } : {}) });
    if (r.outcome !== "skipped") read++;
    added += r.added;
  }
  return { ok: true, read, added };
}

export type SuggestResult = { ok: true; suggestions: ChannelSuggestion[]; cached: boolean } | { ok: false; reason: "off" | "no_key" | "quota" | "failed" };

async function suggestState(db: Admin, topicId: string) {
  const [{ data: row }, { data: followed }] = await Promise.all([
    db.from("social_suggestions").select("results, fetched_at, dismissed").eq("topic_id", topicId).eq("platform", "youtube").maybeSingle(),
    db.from("social_sources").select("account_id").eq("topic_id", topicId).eq("platform", "youtube").limit(500),
  ]);
  return {
    results: (Array.isArray(row?.results) ? row.results : []) as ChannelSuggestion[], fetchedAt: (row?.fetched_at ?? null) as string | null,
    dismissed: ((row?.dismissed ?? []) as string[]), followed: ((followed ?? []) as { account_id: string }[]).map((f) => f.account_id),
  };
}

/**
 * Channels worth following on one feed, found only by searching YouTube for the feed's own place and subjects.
 * Kept per feed for a week, so a second click costs nothing; every call is recorded against the feed.
 */
export async function suggestChannels(topicId: string, fixture?: Fixture, now = Date.now()): Promise<SuggestResult> {
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, reason: "off" };
  const state = await suggestState(db, topicId);
  if (suggestionsFresh(state.fetchedAt, now)) return { ok: true, suggestions: shownSuggestions(state.results, state.followed, state.dismissed), cached: true };
  const key = apiKey();
  if (!key && !fixture) return { ok: false, reason: "no_key" };
  if (!fixture && (await unitsToday(db, now)).units + suggestMaxUnits() > YOUTUBE_QUOTA.dailyAllowance) return { ok: false, reason: "quota" };
  const [{ data: t }, { data: profile }] = await Promise.all([
    db.from("topics").select("name, region, keywords, landmarks, event_currency").eq("id", topicId).maybeSingle(),
    db.from("feed_editorial_profiles").select("languages").eq("topic_id", topicId).maybeSingle(),
  ]);
  if (!t) return { ok: false, reason: "failed" };
  const feed: SuggestFeed = { name: t.name, region: t.region, keywords: t.keywords, landmarks: t.landmarks, currency: t.event_currency, languages: profile?.languages ?? null };
  const meter = { topicId, sourceId: null };
  const found: ChannelCandidate[] = [];
  let searched = 0;
  for (const q of suggestQueries(feed)) {
    const res = await call(db, key, "search", { part: "snippet", type: "channel", q, maxResults: String(SUGGEST.perQuery), ...suggestLocale(feed) }, meter, fixture);
    if (res.ok) { searched++; found.push(...searchedChannels(res.body)); }
    else if (OURS.has(res.reason ?? "")) break;
  }
  if (!searched) return { ok: false, reason: "failed" };
  const kept: ChannelSuggestion[] = [];
  for (const c of suggestCandidates(found, [...state.followed, ...state.dismissed])) {
    const list = await call(db, key, "playlistItems", { part: "snippet,contentDetails", playlistId: shortsPlaylistId(c.channelId), maxResults: "50" }, meter, fixture);
    const s = list.ok ? suggestionFor(c, listedShorts(list.body), feed, now) : null;
    if (s) kept.push(s);
  }
  const results = rankSuggestions(kept);
  const { error } = await db.from("social_suggestions").upsert({ topic_id: topicId, platform: "youtube", results, fetched_at: new Date(now).toISOString(), dismissed: state.dismissed, updated_at: new Date(now).toISOString() }, { onConflict: "topic_id,platform" });
  if (error) return { ok: false, reason: "failed" };
  return { ok: true, suggestions: shownSuggestions(results, state.followed, state.dismissed), cached: false };
}

/** Remember that the owner doesn't want a channel suggested on this feed again; returns what is left to show. */
export async function dismissSuggestion(topicId: string, channelId: string): Promise<SuggestResult> {
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, reason: "off" };
  const state = await suggestState(db, topicId);
  const dismissed = [...new Set([...state.dismissed, channelId])];
  const { error } = await db.from("social_suggestions").upsert({ topic_id: topicId, platform: "youtube", results: state.results, fetched_at: state.fetchedAt, dismissed, updated_at: new Date().toISOString() }, { onConflict: "topic_id,platform" });
  if (error) return { ok: false, reason: "failed" };
  return { ok: true, suggestions: shownSuggestions(state.results, state.followed, dismissed), cached: true };
}

/** Past their week: out of the feed and the pool. Rows are deleted well inside YouTube's 30-day storage limit. */
async function expireByAge(db: Admin, now: number) {
  await db.from("social_items").update({ status: "expired" }).in("status", ["pool", "approved"]).lt("published_at", new Date(now - SOCIAL.feedDays * DAY).toISOString());
  await db.from("social_items").delete().in("status", ["skipped", "expired"]).lt("published_at", new Date(now - SOCIAL.purgeDays * DAY).toISOString());
  await db.from("social_items").delete().lt("refreshed_at", new Date(now - 25 * DAY).toISOString());
}

/** Daily availability check: a video that has gone leaves at once; a failed check removes nothing and is tried again next run. */
async function checkAvailability(db: Admin, key: string | null, now: number, deadline: number, fixture?: Fixture): Promise<{ checked: number; expired: number }> {
  const { data } = await db.from("social_items").select("id, topic_id, source_id, external_id").eq("platform", "youtube")
    .in("status", ["pool", "approved"]).lt("refreshed_at", new Date(now - SOCIAL.recheckHours * 3_600_000).toISOString()).order("refreshed_at").limit(2000);
  const bySource = new Map<string, { id: string; topic_id: string; source_id: string; external_id: string }[]>();
  for (const r of (data ?? []) as { id: string; topic_id: string; source_id: string; external_id: string }[]) bySource.set(r.source_id, [...(bySource.get(r.source_id) ?? []), r]);
  let checked = 0; let expired = 0;
  for (const rows of bySource.values()) {
    for (let i = 0; i < rows.length; i += YOUTUBE_QUOTA.idsPerCall) {
      if (Date.now() > deadline) return { checked, expired };
      const batch = rows.slice(i, i + YOUTUBE_QUOTA.idsPerCall);
      const res = await call(db, key, "videos", { part: "snippet,status", id: batch.map((b) => b.external_id).join(",") }, { topicId: batch[0]!.topic_id, sourceId: batch[0]!.source_id }, fixture);
      const states = videoStates(res.body);
      for (const b of batch) {
        const state = states.get(b.external_id);
        const verdict = availability(res.ok, state);
        if (verdict === "retry") continue;
        checked++;
        if (verdict === "expire") { expired++; await db.from("social_items").update({ status: "expired" }).eq("id", b.id); }
        else await db.from("social_items").update({ refreshed_at: new Date(now).toISOString(), ...(state?.title ? { title: state.title.slice(0, 300) } : {}), ...(state?.thumbnail ? { thumbnail_url: state.thumbnail } : {}) }).eq("id", b.id);
      }
    }
  }
  return { checked, expired };
}

/** The scheduled run: due channels on switched-on feeds (most overdue first), then expiry. Stops before the daily allowance runs out. */
export async function sweep(): Promise<Record<string, unknown>> {
  if (!FEATURES.socialSources) return { skipped: "feature_parked" };
  const db = await admin();
  const now = Date.now();
  const deadline = now + 90_000;
  await expireByAge(db, now);
  const key = apiKey();
  if (!key) return { skipped: "no_key" };
  const { data: feeds } = await db.from("topics").select("id").eq("social_sources_enabled", true).not("is_archived", "is", true).limit(1000);
  const feedIds = ((feeds ?? []) as { id: string }[]).map((f) => f.id);
  if (!feedIds.length) return { feeds: 0 };
  const { data } = await db.from("social_sources").select("id, topic_id, platform, account_id, account_name, quiet_reads, last_new_at, next_check_after, failed_reads")
    .in("topic_id", feedIds).eq("platform", "youtube").eq("is_active", true).order("last_checked_at", { ascending: true, nullsFirst: true }).limit(400);
  const due = ((data ?? []) as SourceRow[]).filter((s) => dueForScheduledRead(s.next_check_after, now));
  let { units } = await unitsToday(db, now);
  const stopAt = YOUTUBE_QUOTA.dailyAllowance * YOUTUBE_QUOTA.stopShare;
  const tally = { read: 0, added: 0, failed: 0, left: 0 };
  for (const src of due) {
    if (units >= stopAt || Date.now() > deadline) { tally.left++; continue; }
    const r = await readSource(db, key, src, { manual: false, now: Date.now() });
    units += r.added > 0 ? 2 : 1;
    if (r.outcome === "failed") tally.failed++; else if (r.outcome !== "skipped") tally.read++;
    tally.added += r.added;
  }
  const checks = units < stopAt ? await checkAvailability(db, key, now, deadline) : { checked: 0, expired: 0 };
  return { feeds: feedIds.length, due: due.length, ...tally, ...checks, unitsToday: units };
}

/** System-only test path: run the real store and expiry code on one feed with canned API answers. */
export async function fixtureRun(topicId: string, input: string | null, fixture: Fixture): Promise<Record<string, unknown>> {
  const db = await admin();
  const added = input ? await addChannel(topicId, input, null, fixture) : null;
  const gathered = input ? null : await gatherFeed(topicId, fixture);
  const now = Date.now();
  await expireByAge(db, now);
  return { added, gathered };
}

export async function verifyJobSecret(secret: string | null): Promise<boolean> {
  if (!secret) return false;
  const db = await admin();
  const { data } = await db.rpc("verify_search_sync_secret", { p_secret: secret });
  return data === true;
}
