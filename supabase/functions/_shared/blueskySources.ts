/**
 * Bluesky accounts as a social source: the pure rules. No feed or account knowledge: callers pass values in.
 * Bluesky is read only through its official public API (public.api.bsky.app, no key). Posts are shown
 * exactly as written, never rewritten; accounts that ask not to be shown to logged-out viewers are left out;
 * a deleted or hidden post leaves the feed at the next hourly check.
 * Re-exported in src/lib/blueskySources.ts; checked by src/test/blueskySources.test.ts.
 */
import { matchReasons, type SuggestFeed } from './socialSources.ts';

export const BLUESKY = {
  /** Posts asked for in one read of an account. */
  feedLimit: 30,
  /** Posts checked in one app.bsky.feed.getPosts call (Bluesky's own maximum). */
  postsPerCheck: 25,
  /** Minutes between deletion checks of a post still waiting or showing. */
  recheckMinutes: 50,
  suggest: {
    /** Searches per click. */
    maxQueries: 3,
    /** Accounts taken from each search (one call whatever the number). */
    perQuery: 25,
    /** Accounts whose posts are checked per click. */
    maxCandidates: 15,
    /** An account needs this many original posts inside the window to be suggested. */
    minPosts: 2,
    windowDays: 30,
    show: 5,
    cacheDays: 7,
  },
} as const;

/** The label an account sets to ask not to be shown to logged-out viewers. */
export const NO_UNAUTHENTICATED = '!no-unauthenticated';
const DAY = 86_400_000;
const HANDLE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/i;
const DID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.%-]+)$/i;
export const isDid = (v: string) => DID.test(v);

/** What the owner pasted: a handle (@name.bsky.social or a custom domain), a DID, or a bsky.app profile link. Null = not an account. */
export function parseBlueskyInput(raw: string): { handle: string } | { did: string } | null {
  let text = String(raw ?? '').trim();
  if (!text) return null;
  const link = /^(?:https?:\/\/)?(?:www\.)?bsky\.app\/profile\/([^/?#\s]+)/i.exec(text);
  if (link) text = decodeURIComponent(link[1]!);
  else if (/^(https?:\/\/|www\.)/i.test(text) || /[/\s]/.test(text)) return null;
  text = text.replace(/^@/, '');
  if (DID.test(text)) return { did: text };
  return HANDLE.test(text) && text.length <= 253 ? { handle: text.toLowerCase() } : null;
}

/** A link to Bluesky's own site. These are never read as websites: accounts are followed as social sources. */
export function isBlueskyLink(raw: string): boolean {
  const text = String(raw ?? '').trim();
  if (!text) return false;
  try { return /^(www\.)?bsky\.app$/i.test(new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`).hostname); } catch { return false; }
}

/** Label values in force (a negation label cancels, so it is left out). */
export function activeLabels(labels: unknown): string[] {
  if (!Array.isArray(labels)) return [];
  return labels.flatMap((l) => { const r = l as { val?: unknown; neg?: unknown }; return typeof r?.val === 'string' && r.neg !== true ? [r.val] : []; });
}
export const optedOut = (labels: string[]) => labels.includes(NO_UNAUTHENTICATED);

export interface BlueskyAccount { did: string; handle: string; name: string; avatar: string | null; description: string; labels: string[] }

/** A profile (app.bsky.actor.getProfile, or one searchActors row) as a plain account. */
export function accountOf(raw: unknown): BlueskyAccount | null {
  const p = raw as Record<string, unknown> | null;
  if (!p || typeof p['did'] !== 'string' || !DID.test(p['did'])) return null;
  const handle = typeof p['handle'] === 'string' ? p['handle'] : '';
  return {
    did: p['did'], handle, name: String(p['displayName'] ?? '').trim() || handle || p['did'],
    avatar: typeof p['avatar'] === 'string' ? p['avatar'] : null, description: String(p['description'] ?? '').replace(/\s+/g, ' ').trim(), labels: activeLabels(p['labels']),
  };
}

/** An account we may follow: it carries no moderation label and has not asked to be hidden from logged-out viewers. */
export const accountAllowed = (a: Pick<BlueskyAccount, 'labels'>) => a.labels.length === 0;

export interface BlueskyPost {
  uri: string; text: string; publishedAt: string; link: string | null;
  /** Labels on the post itself, set by moderators or by its author. */
  labels: string[]; author: BlueskyAccount;
}

const rkey = (uri: string) => uri.split('/').pop() ?? '';
export const postUrl = (did: string, uri: string) => `https://bsky.app/profile/${did}/post/${rkey(uri)}`;
export const profileUrl = (did: string) => `https://bsky.app/profile/${did}`;

/** The one link a post carries: its link card, else the first link in its text. */
export function postLink(record: Record<string, any> | undefined): string | null {
  const candidates = [record?.['embed']?.external?.uri, ...((Array.isArray(record?.['facets']) ? record!['facets'] : []) as any[])
    .flatMap((f) => (Array.isArray(f?.features) ? f.features : [])).filter((f: any) => f?.$type === 'app.bsky.richtext.facet#link').map((f: any) => f.uri)];
  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    try { const u = new URL(c); if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString(); } catch { /* not a link */ }
  }
  return null;
}

/**
 * One account's own posts from an author feed (filter=posts_no_replies): never a repost, a reply, a quote post
 * or a post with no words. A thread's later posts are replies, so only its first post comes through.
 */
export function listedPosts(body: unknown, did: string): BlueskyPost[] {
  const feed = (body as { feed?: unknown[] } | null)?.feed;
  if (!Array.isArray(feed)) return [];
  return feed.flatMap((raw) => {
    const item = raw as { post?: Record<string, any>; reason?: unknown; reply?: unknown };
    const post = item.post; const record = post?.['record'] as Record<string, any> | undefined;
    if (!post || !record || item.reason || item.reply || record['reply']) return [];
    const author = accountOf(post['author']);
    if (!author || author.did !== did || typeof post['uri'] !== 'string' || !post['uri'].startsWith(`at://${did}/app.bsky.feed.post/`)) return [];
    const embed = String(record['embed']?.$type ?? '');
    if (embed.startsWith('app.bsky.embed.record')) return [];
    const text = typeof record['text'] === 'string' ? record['text'] : '';
    const publishedAt = [record['createdAt'], post['indexedAt']].find((t) => typeof t === 'string' && Number.isFinite(Date.parse(t)));
    if (!text.trim() || !publishedAt) return [];
    return [{ uri: post['uri'], text, publishedAt, link: postLink(record), labels: [...activeLabels(post['labels']), ...activeLabels(record['labels']?.values)], author }];
  });
}

/** A post we may show: no moderation or self label of any kind (adult, sexual, graphic and the rest) on it or on its author. */
export const postAllowed = (p: Pick<BlueskyPost, 'labels' | 'author'>) => p.labels.length === 0 && accountAllowed(p.author);

export interface PostState { ok: boolean; handle: string; name: string; avatar: string | null }

/** app.bsky.feed.getPosts rows by address. A post missing from the answer has been deleted or taken down. */
export function postStates(body: unknown): Map<string, PostState> | null {
  const posts = (body as { posts?: unknown[] } | null)?.posts;
  if (!Array.isArray(posts)) return null;
  const out = new Map<string, PostState>();
  for (const raw of posts) {
    const p = raw as Record<string, any>; const author = accountOf(p?.['author']);
    if (typeof p?.['uri'] !== 'string' || !author) continue;
    const labels = [...activeLabels(p['labels']), ...activeLabels(p['record']?.labels?.values)];
    out.set(p['uri'], { ok: labels.length === 0 && accountAllowed(author), handle: author.handle, name: author.name, avatar: author.avatar });
  }
  return out;
}

/**
 * What an hourly check means for one post. A failed or unreadable answer removes nothing ('retry');
 * a post that is gone, or now labelled or hidden, leaves ('remove').
 */
export function postVerdict(states: Map<string, PostState> | null, uri: string): 'keep' | 'remove' | 'retry' {
  if (!states) return 'retry';
  return states.get(uri)?.ok ? 'keep' : 'remove';
}

// ---------------------------------------------------------------------------------------------
// Account suggestions: found only by searching Bluesky for the feed's own place and subjects.

export interface AccountSuggestion { did: string; handle: string; name: string; avatar: string | null; sample: string; posts: number; matches: string[] }

/** Accounts in one searchActors answer that we may follow. */
export function searchedAccounts(body: unknown): BlueskyAccount[] {
  const actors = (body as { actors?: unknown[] } | null)?.actors;
  if (!Array.isArray(actors)) return [];
  return actors.flatMap((a) => { const acc = accountOf(a); return acc && accountAllowed(acc) ? [acc] : []; });
}

const mentions = (text: string, place: string) => !!place && ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${place.toLowerCase()} `);

/**
 * The accounts worth a posts check: each once, never one already followed or dismissed. On a feed with a place,
 * accounts that name the place about themselves go first, so a search for "Eastbourne news" checks local voices
 * before big national accounts.
 */
export function accountCandidates(found: BlueskyAccount[], exclude: Iterable<string>, s: { maxCandidates: number } = BLUESKY.suggest, place = ''): BlueskyAccount[] {
  const out = new Set<string>(exclude);
  const once = found.filter((c) => !out.has(c.did) && !!out.add(c.did));
  const local = (c: BlueskyAccount) => mentions(`${c.name} ${c.handle} ${c.description}`, place.trim());
  return [...once.filter(local), ...once.filter((c) => !local(c))].slice(0, s.maxCandidates);
}

/** A suggestion, or null when the account posts too little of its own or says nothing the feed is about. */
export function accountSuggestionFor(a: BlueskyAccount, posts: BlueskyPost[], feed: SuggestFeed, now: number, s: { minPosts: number; windowDays: number } = BLUESKY.suggest): AccountSuggestion | null {
  const recent = posts.filter((p) => postAllowed(p)).filter((p) => { const age = now - Date.parse(p.publishedAt); return age >= 0 && age <= s.windowDays * DAY; })
    .sort((x, y) => Date.parse(y.publishedAt) - Date.parse(x.publishedAt));
  if (recent.length < s.minPosts) return null;
  const words = [a.name, a.description, ...recent.map((r) => r.text)].join(' . ');
  const matches = matchReasons(words, feed);
  // A feed about a place only suggests accounts that talk about that place; a general subject word alone is not enough.
  const place = String(feed.region ?? '').trim();
  if (!matches.length || (place && !mentions(words, place))) return null;
  return { did: a.did, handle: a.handle, name: a.name, avatar: a.avatar, sample: recent[0]!.text.replace(/\s+/g, ' ').trim().slice(0, 140), posts: recent.length, matches };
}

export const rankAccounts = (list: AccountSuggestion[]) => [...list].sort((a, b) => b.matches.length - a.matches.length || b.posts - a.posts);

/** What the owner sees: never a followed or dismissed account, at most five. */
export function shownAccounts(list: AccountSuggestion[], followed: Iterable<string>, dismissed: Iterable<string>, s: { show: number } = BLUESKY.suggest): AccountSuggestion[] {
  const out = new Set<string>([...followed, ...dismissed]);
  return list.filter((c) => !out.has(c.did)).slice(0, s.show);
}

/** "about 3 posts a week", from the posts counted inside the window. A read holds at most `feedLimit` posts, so busy accounts read as "or more". */
export function postRate(posts: number, s: { windowDays: number } = BLUESKY.suggest): string {
  const weekly = posts / (s.windowDays / 7);
  if (weekly >= 1) return `about ${Math.round(weekly)} ${Math.round(weekly) === 1 ? 'post' : 'posts'} a week`;
  return `about ${posts} ${posts === 1 ? 'post' : 'posts'} a month`;
}

/** The Bluesky line in the daily spend email. */
export const blueskyLine = (calls: number) => `Bluesky API: ${calls} ${calls === 1 ? 'call' : 'calls'}. No charge.`;
