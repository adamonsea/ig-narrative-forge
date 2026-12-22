/**
 * Social sources: the pure rules (YouTube Shorts first, Bluesky later). No feed or source knowledge:
 * callers pass values in. Reading YouTube goes only through the official Data API (never the public
 * feed address, which YouTube's robots.txt refuses), and stored details are refreshed daily and
 * removed well inside the 30 days YouTube's Developer Policies allow.
 * Re-exported in src/lib/socialSources.ts; checked by src/test/socialSources.test.ts.
 */
export const SOCIAL = {
  /** New items taken from one account in one read. */
  maxPerRead: 5,
  /** An item older than this when first seen is not added. */
  firstSightMaxHours: 72,
  /** An item leaves the feed and the pool this long after it was posted. */
  feedDays: 7,
  /** Skipped and expired rows are deleted this long after posting; nothing is kept past it. */
  purgeDays: 14,
  /** Hours between availability checks of an item still showing. */
  recheckHours: 20,
  /** Failed reads in a row before the account shows Can't read. */
  failedReads: 3,
} as const;

export const YOUTUBE_QUOTA = {
  /** YouTube's free daily allowance for reads (resets at midnight Pacific Time). */
  dailyAllowance: 10_000,
  /** The daily email warns from this share of the allowance. */
  warnShare: 0.8,
  /** Scheduled reads stop for the day from this share, so owners' own actions still work. */
  stopShare: 0.95,
  /** Every call we make (playlistItems.list, videos.list, channels.list) costs one unit. */
  unitsPerCall: 1,
  /** Scheduled reads of a followed channel in a day, before back-off. */
  readsPerDay: 3,
  /** Video ids checked in one videos.list call. */
  idsPerCall: 50,
} as const;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const CHANNEL_ID = /^UC[\w-]{22}$/;

export type ChannelInput = { channelId: string } | { handle: string } | { username: string } | { pageUrl: string };

/** What the owner pasted: a channel ID, an @handle, or a channel link. Null = not a channel (e.g. a video link). */
export function parseChannelInput(raw: string): ChannelInput | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  if (CHANNEL_ID.test(text)) return { channelId: text };
  if (/^@[\w.-]{3,30}$/.test(text)) return { handle: text };
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!/^(www\.|m\.)?youtube\.com$/i.test(url.hostname)) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const [first, second] = parts;
  if (!first) return null;
  if (first === 'channel' && second && CHANNEL_ID.test(second)) return { channelId: second };
  if (/^@[\w.-]{3,30}$/.test(first)) return { handle: first };
  if (first === 'user' && second) return { username: second };
  if (first === 'c' && second) return { pageUrl: `https://www.youtube.com/c/${encodeURIComponent(second)}` };
  return null;
}

/** A link to YouTube of any kind. These are never read as websites: channels go to social sources, everything else is refused. */
export function isYouTubeLink(raw: string): boolean {
  const text = String(raw ?? '').trim();
  if (!text) return false;
  try {
    const host = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`).hostname.toLowerCase();
    return /^([\w-]+\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(host);
  } catch { return false; }
}

/** The channel ID a public channel page states about itself. */
export function channelIdFromHtml(html: string): string | null {
  const m = /<link[^>]+rel="canonical"[^>]+href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(html);
  return m?.[1] ?? null;
}

/** YouTube's own Shorts-only list for a channel. */
export const shortsPlaylistId = (channelId: string) => `UUSH${channelId.slice(2)}`;
export const shortUrl = (videoId: string) => `https://www.youtube.com/shorts/${videoId}`;
export const channelUrl = (channelId: string) => `https://www.youtube.com/channel/${channelId}`;
/** The official player on YouTube's privacy-enhanced address; loaded only when a reader taps play. */
export const embedUrl = (videoId: string) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&playsinline=1&rel=0`;

export interface ListedShort { id: string; publishedAt: string; title: string; thumbnail: string | null; channelTitle: string | null }

/** playlistItems.list rows as plain items; rows with no video or date are dropped. */
export function listedShorts(body: unknown): ListedShort[] {
  const items = (body as { items?: unknown[] } | null)?.items;
  if (!Array.isArray(items)) return [];
  return items.flatMap((raw) => {
    const r = raw as { snippet?: Record<string, any>; contentDetails?: Record<string, any> };
    const id = r.contentDetails?.['videoId'] ?? r.snippet?.['resourceId']?.videoId;
    const publishedAt = r.contentDetails?.['videoPublishedAt'] ?? r.snippet?.['publishedAt'];
    if (typeof id !== 'string' || typeof publishedAt !== 'string' || !Number.isFinite(Date.parse(publishedAt))) return [];
    return [{ id, publishedAt, title: String(r.snippet?.['title'] ?? '').trim(), thumbnail: bestThumbnail(r.snippet?.['thumbnails']), channelTitle: r.snippet?.['videoOwnerChannelTitle'] ?? r.snippet?.['channelTitle'] ?? null }];
  });
}

export function bestThumbnail(t: unknown): string | null {
  const set = (t ?? {}) as Record<string, { url?: string } | undefined>;
  for (const k of ['maxres', 'standard', 'high', 'medium', 'default']) if (set[k]?.url) return set[k]!.url!;
  return null;
}

/** The items to add from one read: not seen before, no older than the first-sight limit, newest first, capped. */
export function pickNewShorts<T extends { id: string; publishedAt: string }>(listed: T[], known: Set<string>, now: number, s: { maxPerRead: number; firstSightMaxHours: number } = SOCIAL): T[] {
  const seen = new Set<string>();
  return listed
    .filter((i) => !known.has(i.id) && !seen.has(i.id) && !!seen.add(i.id))
    .filter((i) => { const age = now - Date.parse(i.publishedAt); return age <= s.firstSightMaxHours * HOUR && age > -HOUR; })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, s.maxPerRead);
}

export interface VideoState { id: string; ok: boolean; title: string | null; thumbnail: string | null; tags: string[]; linkedUrl: string | null }

/** videos.list rows: `ok` only when the video is public and may be embedded. An id missing from the answer is gone. */
export function videoStates(body: unknown): Map<string, VideoState> {
  const out = new Map<string, VideoState>();
  const items = (body as { items?: unknown[] } | null)?.items;
  if (!Array.isArray(items)) return out;
  for (const raw of items) {
    const v = raw as { id?: string; snippet?: Record<string, any>; status?: Record<string, any> };
    if (typeof v.id !== 'string') continue;
    out.set(v.id, {
      id: v.id, ok: v.status?.['privacyStatus'] === 'public' && v.status?.['embeddable'] !== false,
      title: typeof v.snippet?.['title'] === 'string' ? v.snippet['title'].trim() : null,
      thumbnail: bestThumbnail(v.snippet?.['thumbnails']), tags: itemTags(v.snippet?.['tags']), linkedUrl: linkedArticleUrl(v.snippet?.['description']),
    });
  }
  return out;
}

/** Up to three lower-case tags, as stories hold them. */
export function itemTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const out: string[] = [];
  for (const t of tags) {
    const tag = String(t ?? '').toLowerCase().replace(/^#/, '').replace(/\s+/g, ' ').trim();
    if (tag && tag.length <= 40 && !out.includes(tag)) out.push(tag);
    if (out.length === 3) break;
  }
  return out;
}

const NOT_ARTICLES = /(^|\.)(youtube\.com|youtu\.be|google\.com|instagram\.com|facebook\.com|tiktok\.com|x\.com|twitter\.com|threads\.net|linktr\.ee|bsky\.app|whatsapp\.com|t\.me)$/i;
/** The first link in the description that points at an article rather than another social page. */
export function linkedArticleUrl(description: unknown): string | null {
  for (const m of String(description ?? '').matchAll(/https?:\/\/[^\s<>"')]+/g)) {
    try {
      const u = new URL(m[0].replace(/[.,;:!?]+$/, ''));
      if (!NOT_ARTICLES.test(u.hostname) && u.pathname.length > 1) return u.toString();
    } catch { /* not a link */ }
  }
  return null;
}

/** Past its week in the feed (or the pool). */
export const pastFeedLife = (publishedAt: string, now: number, s: { feedDays: number } = SOCIAL) => now - Date.parse(publishedAt) > s.feedDays * DAY;

export type AvailabilityCheck = { state: 'ok' | 'gone' } | { state: 'unknown' };
/**
 * What a daily availability check means for one item. A failed call removes nothing (`answered` false);
 * an answer that leaves the video out, or says it is no longer public or embeddable, means it has gone.
 */
export function availability(answered: boolean, state: VideoState | undefined): 'keep' | 'expire' | 'retry' {
  if (!answered) return 'retry';
  return state?.ok ? 'keep' : 'expire';
}

/** Due for its daily availability check. */
export const recheckDue = (refreshedAt: string, now: number, s: { recheckHours: number } = SOCIAL) => now - Date.parse(refreshedAt) >= s.recheckHours * HOUR;

/** The start of YouTube's quota day (midnight Pacific Time) as a UTC instant. */
export function quotaDayStart(now: number): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(now));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Math.floor(now / 1000) * 1000 - ((n('hour') % 24) * 3600 + n('minute') * 60 + n('second')) * 1000;
}

/** Expected units a day for this many followed channels: scheduled reads plus one daily availability check each. */
export function quotaEstimate(channels: number, q = YOUTUBE_QUOTA): { units: number; share: number } {
  const units = Math.max(0, channels) * (q.readsPerDay + 1) * q.unitsPerCall;
  return { units, share: units / q.dailyAllowance };
}

const pct = (share: number) => `${share >= 0.1 ? Math.round(share * 100) : (share * 100).toFixed(1)}%`;
/** The YouTube line in the daily spend email. */
export function quotaLine(calls: number, units: number, q = YOUTUBE_QUOTA): string {
  return `YouTube API: ${calls} ${calls === 1 ? 'call' : 'calls'}, ${units} of ${q.dailyAllowance.toLocaleString('en-GB')} free units (${pct(units / q.dailyAllowance)}). No charge.`;
}
/** The warning for the daily email once use reaches the warning share of the free allowance. */
export function quotaAlert(units: number, q = YOUTUBE_QUOTA): { key: string; title: string; detail: string; urgent?: boolean } | null {
  const share = units / q.dailyAllowance;
  if (share < q.warnShare) return null;
  return {
    key: 'youtube-quota', title: `YouTube API use at ${pct(share)} of the free daily allowance`,
    detail: `${units} of ${q.dailyAllowance.toLocaleString('en-GB')} units used. Scheduled reads stop for the day at ${pct(q.stopShare)}; ask Google for a higher allowance before following more channels.`,
    ...(share >= q.stopShare ? { urgent: true } : {}),
  };
}
