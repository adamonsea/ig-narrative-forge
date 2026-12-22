/**
 * Bluesky accounts as a social source, server side. Reads go only through Bluesky's official public API
 * (public.api.bsky.app, no key); rules come from _shared/blueskySources.ts. One entry point per job
 * (addAccount, gatherAccounts, sweepAccounts, checkPosts, suggestAccounts). Every call is recorded in
 * api_usage with its feed and account. Posts are stored as written and never go near the writer,
 * illustrator or Autopilot.
 */
import { FEATURES } from "../../supabase/functions/_shared/parked-features.ts";
import { SOCIAL, pickNewShorts, suggestQueries, suggestionsFresh, type SuggestFeed } from "../../supabase/functions/_shared/socialSources.ts";
import {
  BLUESKY, accountAllowed, accountCandidates, accountOf, accountSuggestionFor, isDid, listedPosts, optedOut, parseBlueskyInput, postAllowed,
  postStates, postUrl, postVerdict, profileUrl, rankAccounts, searchedAccounts, shownAccounts, type AccountSuggestion, type BlueskyAccount,
} from "../../supabase/functions/_shared/blueskySources.ts";
import { dueForScheduledRead, rhythmAfterRead } from "../../supabase/functions/_shared/sourceRhythm.ts";
import { feedEnabled } from "./social.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;
const API = "https://public.api.bsky.app/xrpc";
const AGENT = "CuratrBot/1.0 (+https://curatr.pro; legal@curatr.pro)";
const DAY = 86_400_000;

type Method = "com.atproto.identity.resolveHandle" | "app.bsky.actor.getProfile" | "app.bsky.feed.getAuthorFeed" | "app.bsky.feed.getPosts" | "app.bsky.actor.searchActors";
/** Canned answers by method, for tests: nothing is fetched or recorded. A missing method answers as a failed call. */
export type BlueskyFixture = Partial<Record<Method, unknown>>;
interface Meter { topicId: string; sourceId: string | null }
interface ApiResult { ok: boolean; status: number; body: unknown }

async function admin(): Promise<Admin> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** One public API call, recorded against its feed and account. */
async function call(db: Admin, method: Method, params: [string, string][], meter: Meter, fixture?: BlueskyFixture): Promise<ApiResult> {
  if (fixture) {
    const body = fixture[method];
    return body === undefined ? { ok: false, status: 0, body: null } : { ok: true, status: 200, body };
  }
  let status = 0; let body: unknown = null;
  try {
    const res = await fetch(`${API}/${method}?${new URLSearchParams(params)}`, { headers: { Accept: "application/json", "User-Agent": AGENT }, signal: AbortSignal.timeout(15_000) });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch { /* recorded as failed below */ }
  try {
    await db.from("api_usage").insert({
      service_name: "bluesky", operation: method.split(".").pop(), outcome: status === 200 || status === 400 ? "ok" : status === 429 ? "refused" : "failed",
      quota_units: 0, tokens_used: 0, cost_usd: 0, credits: 0, topic_id: meter.topicId, source_id: meter.sourceId,
    });
  } catch { /* a missing record must never break the read */ }
  return { ok: status === 200, status, body };
}

interface SourceRow {
  id: string; topic_id: string; platform: string; account_id: string; account_name: string;
  quiet_reads: number; last_new_at: string | null; next_check_after: string | null; failed_reads: number;
}
const SOURCE_COLS = "id, topic_id, platform, account_id, account_name, quiet_reads, last_new_at, next_check_after, failed_reads";
export interface ReadResult { sourceId: string; outcome: "new" | "quiet" | "failed" | "skipped"; added: number; reason?: string }

/** One read of one account: its own recent posts, the new ones into the pool, its rhythm updated. */
export async function readAccount(db: Admin, src: SourceRow, o: { manual: boolean; now: number; fixture?: BlueskyFixture }): Promise<ReadResult> {
  const at = new Date(o.now).toISOString();
  const res = await call(db, "app.bsky.feed.getAuthorFeed", [["actor", src.account_id], ["filter", "posts_no_replies"], ["limit", String(BLUESKY.feedLimit)]], { topicId: src.topic_id, sourceId: src.id }, o.fixture);
  // Our own trouble (network, rate limit, Bluesky down) is never held against the account.
  if (!res.ok && res.status !== 400) return { sourceId: src.id, outcome: "skipped", added: 0, reason: res.status === 429 ? "rate_limited" : "unavailable" };
  if (!res.ok) {
    await db.from("social_sources").update({ failed_reads: src.failed_reads + 1, last_error: "not_found", last_checked_at: at }).eq("id", src.id);
    return { sourceId: src.id, outcome: "failed", added: 0, reason: "not_found" };
  }
  const listed = listedPosts(res.body, src.account_id);
  const author = listed[0]?.author;
  // An account that now asks not to be shown outside Bluesky (or has been labelled) stops showing at once.
  if (author && !accountAllowed(author)) {
    await db.from("social_items").update({ status: "expired" }).eq("source_id", src.id).in("status", ["pool", "approved"]);
    await db.from("social_sources").update({ failed_reads: SOCIAL.failedReads, last_error: optedOut(author.labels) ? "private" : "labelled", last_checked_at: at }).eq("id", src.id);
    return { sourceId: src.id, outcome: "failed", added: 0, reason: "private" };
  }
  const allowed = listed.filter(postAllowed).map((p) => ({ ...p, id: p.uri }));
  const ids = allowed.map((p) => p.id);
  const { data: knownRows } = ids.length
    ? await db.from("social_items").select("external_id").eq("topic_id", src.topic_id).eq("platform", "bluesky").in("external_id", ids)
    : { data: [] };
  const known = new Set<string>(((knownRows ?? []) as { external_id: string }[]).map((r) => r.external_id));
  const picks = pickNewShorts(allowed, known, o.now);
  let added = 0;
  if (picks.length) {
    const rows = picks.map((p) => ({
      topic_id: src.topic_id, source_id: src.id, platform: "bluesky", external_id: p.uri, account_id: src.account_id,
      account_name: p.author.name, account_handle: p.author.handle, title: p.text.slice(0, 3000), url: postUrl(src.account_id, p.uri),
      thumbnail_url: p.author.avatar, published_at: p.publishedAt, tags: [], linked_url: p.link, status: "pool",
    }));
    const { data: saved, error } = await db.from("social_items").upsert(rows, { onConflict: "topic_id,platform,external_id", ignoreDuplicates: true }).select("id");
    if (error) return { sourceId: src.id, outcome: "skipped", added: 0, reason: "store_failed" };
    added = (saved ?? []).length;
  }
  const rhythm = rhythmAfterRead(src, added > 0 ? "new" : "quiet", !o.manual, o.now);
  await db.from("social_sources").update({
    ...rhythm, failed_reads: 0, last_error: null, last_checked_at: at, ...(author ? { account_name: author.name, handle: author.handle } : {}),
  }).eq("id", src.id);
  return { sourceId: src.id, outcome: added > 0 ? "new" : "quiet", added };
}

export type AddAccountResult = { ok: true; name: string; added: number } | { ok: false; reason: "off" | "not_account" | "not_found" | "private" | "failed" };

/** Follow a Bluesky account on one feed (stored by its permanent DID), then read it once. */
export async function addAccount(topicId: string, input: string, userId: string | null, fixture?: BlueskyFixture): Promise<AddAccountResult> {
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, reason: "off" };
  const parsed = parseBlueskyInput(input);
  if (!parsed) return { ok: false, reason: "not_account" };
  const meter = { topicId, sourceId: null };
  let did = "did" in parsed ? parsed.did : null;
  if ("handle" in parsed) {
    const res = await call(db, "com.atproto.identity.resolveHandle", [["handle", parsed.handle]], meter, fixture);
    did = (res.body as { did?: string } | null)?.did ?? null;
    if (!res.ok || !did || !isDid(did)) return { ok: false, reason: res.ok || res.status === 400 ? "not_found" : "failed" };
  }
  const prof = await call(db, "app.bsky.actor.getProfile", [["actor", did!]], meter, fixture);
  const account: BlueskyAccount | null = prof.ok ? accountOf(prof.body) : null;
  if (!account) return { ok: false, reason: prof.ok || prof.status === 400 ? "not_found" : "failed" };
  if (!accountAllowed(account)) return { ok: false, reason: "private" };
  const { data: row, error } = await db.from("social_sources").upsert({
    topic_id: topicId, platform: "bluesky", account_id: account.did, account_name: account.name, handle: account.handle,
    url: profileUrl(account.did), is_active: true, added_by: userId,
  }, { onConflict: "topic_id,platform,account_id" }).select(SOURCE_COLS).single();
  if (error || !row) return { ok: false, reason: "failed" };
  const read = await readAccount(db, row as SourceRow, { manual: true, now: Date.now(), ...(fixture ? { fixture } : {}) });
  return { ok: true, name: account.name, added: read.added };
}

/** The owner's Gather for one feed: every followed account, straight away. */
export async function gatherAccounts(topicId: string, fixture?: BlueskyFixture): Promise<{ ok: boolean; read: number; added: number; reason?: string }> {
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, read: 0, added: 0, reason: "off" };
  const { data } = await db.from("social_sources").select(SOURCE_COLS).eq("topic_id", topicId).eq("platform", "bluesky").eq("is_active", true).limit(100);
  let added = 0; let read = 0;
  for (const src of (data ?? []) as SourceRow[]) {
    const r = await readAccount(db, src, { manual: true, now: Date.now(), ...(fixture ? { fixture } : {}) });
    if (r.outcome !== "skipped") read++;
    added += r.added;
  }
  return { ok: true, read, added };
}

/** The scheduled read: due accounts on switched-on feeds, most overdue first. */
export async function sweepAccounts(): Promise<Record<string, unknown>> {
  if (!FEATURES.socialSources) return { skipped: "feature_parked" };
  const db = await admin();
  const now = Date.now(); const deadline = now + 60_000;
  const { data: feeds } = await db.from("topics").select("id").eq("social_sources_enabled", true).not("is_archived", "is", true).limit(1000);
  const feedIds = ((feeds ?? []) as { id: string }[]).map((f) => f.id);
  if (!feedIds.length) return { feeds: 0 };
  const { data } = await db.from("social_sources").select(SOURCE_COLS).in("topic_id", feedIds).eq("platform", "bluesky").eq("is_active", true)
    .order("last_checked_at", { ascending: true, nullsFirst: true }).limit(400);
  const due = ((data ?? []) as SourceRow[]).filter((s) => dueForScheduledRead(s.next_check_after, now));
  const tally = { read: 0, added: 0, failed: 0, left: 0 };
  for (const src of due) {
    if (Date.now() > deadline) { tally.left++; continue; }
    const r = await readAccount(db, src, { manual: false, now: Date.now() });
    if (r.outcome === "failed") tally.failed++; else if (r.outcome !== "skipped") tally.read++;
    tally.added += r.added;
  }
  return { feeds: feedIds.length, due: due.length, ...tally };
}

/**
 * The hourly deletion check, separate from gathering: a post that was deleted, taken down or labelled on
 * Bluesky leaves the pool and the feed. A failed or unreadable answer removes nothing and is tried next hour.
 */
export async function checkPosts(o: { fixture?: BlueskyFixture; topicId?: string; force?: boolean } = {}): Promise<{ checked: number; removed: number; failedCalls: number }> {
  const tally = { checked: 0, removed: 0, failedCalls: 0 };
  if (!FEATURES.socialSources) return tally;
  const db = await admin();
  const now = Date.now(); const deadline = now + 45_000;
  // Past their week: out of the feed and the pool, whatever the platform.
  await db.from("social_items").update({ status: "expired" }).in("status", ["pool", "approved"]).lt("published_at", new Date(now - SOCIAL.feedDays * DAY).toISOString());
  let q = db.from("social_items").select("id, topic_id, source_id, external_id").eq("platform", "bluesky").in("status", ["pool", "approved"]).order("refreshed_at").limit(1000);
  if (!o.force) q = q.lt("refreshed_at", new Date(now - BLUESKY.recheckMinutes * 60_000).toISOString());
  if (o.topicId) q = q.eq("topic_id", o.topicId);
  const { data } = await q;
  type Row = { id: string; topic_id: string; source_id: string; external_id: string };
  const bySource = new Map<string, Row[]>();
  for (const r of (data ?? []) as Row[]) bySource.set(r.source_id, [...(bySource.get(r.source_id) ?? []), r]);
  for (const rows of bySource.values()) {
    for (let i = 0; i < rows.length; i += BLUESKY.postsPerCheck) {
      if (Date.now() > deadline) return tally;
      const batch = rows.slice(i, i + BLUESKY.postsPerCheck);
      const res = await call(db, "app.bsky.feed.getPosts", batch.map((b) => ["uris", b.external_id] as [string, string]), { topicId: batch[0]!.topic_id, sourceId: batch[0]!.source_id }, o.fixture);
      const states = res.ok ? postStates(res.body) : null;
      if (!states) { tally.failedCalls++; continue; }
      for (const b of batch) {
        const verdict = postVerdict(states, b.external_id);
        if (verdict === "retry") continue;
        tally.checked++;
        if (verdict === "remove") { tally.removed++; await db.from("social_items").update({ status: "expired" }).eq("id", b.id); }
        else {
          const s = states.get(b.external_id)!;
          await db.from("social_items").update({ refreshed_at: new Date(now).toISOString(), account_name: s.name, account_handle: s.handle, thumbnail_url: s.avatar }).eq("id", b.id);
        }
      }
    }
  }
  return tally;
}

export type SuggestAccountsResult = { ok: true; suggestions: AccountSuggestion[]; cached: boolean } | { ok: false; reason: "off" | "failed" };

async function suggestState(db: Admin, topicId: string) {
  const [{ data: row }, { data: followed }] = await Promise.all([
    db.from("social_suggestions").select("results, fetched_at, dismissed").eq("topic_id", topicId).eq("platform", "bluesky").maybeSingle(),
    db.from("social_sources").select("account_id").eq("topic_id", topicId).eq("platform", "bluesky").limit(500),
  ]);
  return {
    results: (Array.isArray(row?.results) ? row.results : []) as AccountSuggestion[], fetchedAt: (row?.fetched_at ?? null) as string | null,
    dismissed: ((row?.dismissed ?? []) as string[]), followed: ((followed ?? []) as { account_id: string }[]).map((f) => f.account_id),
  };
}

/**
 * Accounts worth following on one feed, found only by searching Bluesky for the feed's own place and subjects
 * (never from what other feeds follow). Kept per feed for a week; every call is recorded against the feed.
 */
export async function suggestAccounts(topicId: string, fixture?: BlueskyFixture, now = Date.now()): Promise<SuggestAccountsResult> {
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, reason: "off" };
  const state = await suggestState(db, topicId);
  if (suggestionsFresh(state.fetchedAt, now, BLUESKY.suggest)) return { ok: true, suggestions: shownAccounts(state.results, state.followed, state.dismissed), cached: true };
  const { data: t } = await db.from("topics").select("name, region, keywords, landmarks").eq("id", topicId).maybeSingle();
  if (!t) return { ok: false, reason: "failed" };
  const feed: SuggestFeed = { name: t.name, region: t.region, keywords: t.keywords, landmarks: t.landmarks };
  const meter = { topicId, sourceId: null };
  const found: BlueskyAccount[] = [];
  let searched = 0;
  for (const q of suggestQueries(feed, BLUESKY.suggest)) {
    const res = await call(db, "app.bsky.actor.searchActors", [["q", q], ["limit", String(BLUESKY.suggest.perQuery)]], meter, fixture);
    if (res.ok) { searched++; found.push(...searchedAccounts(res.body)); }
  }
  if (!searched) return { ok: false, reason: "failed" };
  const kept: AccountSuggestion[] = [];
  for (const c of accountCandidates(found, [...state.followed, ...state.dismissed], BLUESKY.suggest, String(t.region ?? ""))) {
    const list = await call(db, "app.bsky.feed.getAuthorFeed", [["actor", c.did], ["filter", "posts_no_replies"], ["limit", String(BLUESKY.feedLimit)]], meter, fixture);
    const s = list.ok ? accountSuggestionFor(c, listedPosts(list.body, c.did), feed, now) : null;
    if (s) kept.push(s);
  }
  const results = rankAccounts(kept);
  const stamp = new Date(now).toISOString();
  const { error } = await db.from("social_suggestions").upsert({ topic_id: topicId, platform: "bluesky", results, fetched_at: stamp, dismissed: state.dismissed, updated_at: stamp }, { onConflict: "topic_id,platform" });
  if (error) return { ok: false, reason: "failed" };
  return { ok: true, suggestions: shownAccounts(results, state.followed, state.dismissed), cached: false };
}

/** Remember that the owner doesn't want an account suggested on this feed again; returns what is left to show. */
export async function dismissAccount(topicId: string, did: string): Promise<SuggestAccountsResult> {
  const db = await admin();
  if (!(await feedEnabled(db, topicId))) return { ok: false, reason: "off" };
  const state = await suggestState(db, topicId);
  const dismissed = [...new Set([...state.dismissed, did])];
  const { error } = await db.from("social_suggestions").upsert({ topic_id: topicId, platform: "bluesky", results: state.results, fetched_at: state.fetchedAt, dismissed, updated_at: new Date().toISOString() }, { onConflict: "topic_id,platform" });
  if (error) return { ok: false, reason: "failed" };
  return { ok: true, suggestions: shownAccounts(state.results, state.followed, dismissed), cached: true };
}
