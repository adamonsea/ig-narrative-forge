/**
 * Social posts an owner picks by link (Facebook, Instagram, YouTube): the pure rules. IO lives in
 * src/lib/socialLinks.server.ts. A person picks each one; nothing here follows an account, and these
 * posts never go near the writer, illustrator, Autopilot, tagging or credits.
 *
 * What we proved from our servers on 23 Dec 2026 (keep for the day an automatic recheck is added):
 * - Facebook share links (facebook.com/share/..., fb.watch/...) answer one plain request with a 302 to the
 *   full address (/reel/<id>/ or similar). A made-up share link answers 200 with no redirect, and so can a
 *   login or consent page, so anything but a redirect to a post is treated as "ask for the full link".
 *   Facebook's player does not accept a share link.
 *   EXCEPTION, decided by Adam on 23 Dec 2026: Facebook's rules file refuses automated requests to /share/,
 *   and we normally never work round a rules file. A single link pasted by a person is the one exception:
 *   only when a signed-in manager of that feed presses the button in Add a story (never a schedule, sweep,
 *   gather or any other code), one plain request per redirect that names itself as CuratrBot, no retries,
 *   no browser disguise, and only the redirect's address is read. Nothing on the page is read or stored.
 *   The rules-file rule stays exactly as it is for all other gathering. Instagram share links are not followed.
 * - Meta's link check (graph.facebook.com/<version>/oembed_video, oembed_post, instagram_oembed) needs no token.
 *   Instagram: a real post answers 200; a missing or private one answers 400 with error code 24. That is a
 *   clear "gone" answer and is what a recheck should use (remove only after two on separate days).
 *   Facebook: oembed_video answers 200 for any address, real or not, and oembed_post refuses real posts,
 *   so Facebook has NO usable check. A Facebook link is only checked by its shape; do not build a recheck on it.
 *   Neither returns the author or a picture any more, and Facebook returns no height, so a video's shape is unknown.
 * - Embeds show signed out at phone width: facebook.com/plugins/video.php and post.php with the full address,
 *   instagram.com/(p|reel)/<code>/embed/ (it reports its own height in a "MEASURE" message), and YouTube's no-cookie player.
 * - YouTube: the Data API (videos.list, 1 unit) says whether a video is public and embeddable.
 */
import { embedUrl } from './socialSources.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type LinkPlatform = 'facebook' | 'instagram' | 'youtube';
export type LinkKind = 'post' | 'video' | 'reel';

export const LINKS = {
  showDays: [3, 7, 30] as readonly number[],
  defaultDays: 7,
  headlineMax: 120,
  postedByMax: 80,
  /** Requests made when an owner's Facebook share link is followed; every hop must stay on an allowed host. */
  maxHops: 2,
  /** On for Facebook only, and only from the owner's button in Add a story: see the exception in the notes above. */
  resolveShareLinks: true,
  /** Facebook's post player is laid out between these widths; narrower cards scale it down evenly. */
  fbPostMin: 350,
  fbPostMax: 750,
  /** YouTube's title and thumbnail may be held for 30 days at most; the longest stay ends just inside that. */
  youtubeMaxMs: 30 * DAY - 2 * HOUR,
};

export const PLATFORM_NAME: Record<LinkPlatform, string> = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube' };

/** Exact hosts only: a look-alike such as facebook.com.example.com matches nothing. */
const HOSTS: Record<string, LinkPlatform> = {
  'facebook.com': 'facebook', 'www.facebook.com': 'facebook', 'm.facebook.com': 'facebook', 'fb.watch': 'facebook', 'www.fb.watch': 'facebook',
  'instagram.com': 'instagram', 'www.instagram.com': 'instagram', 'm.instagram.com': 'instagram',
  'youtube.com': 'youtube', 'www.youtube.com': 'youtube', 'm.youtube.com': 'youtube', 'youtu.be': 'youtube', 'www.youtu.be': 'youtube',
};

export type ParsedLink =
  | { state: 'ok'; platform: LinkPlatform; kind: LinkKind; externalId: string; url: string; postedBy: string | null }
  /** A short share link: it only says where the post is once its full address is known. */
  | { state: 'share'; platform: LinkPlatform; url: string }
  /** One of our platforms, but not a single public post (a profile, a group, a playlist). */
  | { state: 'unsupported'; platform: LinkPlatform };

function toUrl(input: string): URL | null {
  const raw = String(input ?? '').trim();
  if (!raw || raw.length > 600 || /\s/.test(raw)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password || u.port) return null;
    return u;
  } catch { return null; }
}

/** The platform behind a link, or null for anything else (a news article, a look-alike host). */
export function linkPlatform(input: string): LinkPlatform | null {
  const u = toUrl(input);
  return u ? HOSTS[u.hostname.toLowerCase()] ?? null : null;
}

const SAFE = /^[\w.-]+$/;
const DIGITS = /^\d{5,25}$/;
const FB_POST = /^(pfbid[A-Za-z0-9]{20,120}|\d{5,25})$/;
const IG_CODE = /^[\w-]{5,40}$/;
const YT_ID = /^[\w-]{11}$/;

/**
 * What a pasted link is. Null: not one of our platforms, so the box treats it as a news article as before.
 * The address we keep is rebuilt from the checked parts, never the pasted text.
 */
export function parseSocialLink(input: string): ParsedLink | null {
  const u = toUrl(input);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const platform = HOSTS[host];
  if (!platform) return null;
  const segs = u.pathname.split('/').filter(Boolean);
  const none: ParsedLink = { state: 'unsupported', platform };
  if (!segs.every((s) => SAFE.test(s))) return none;
  const q = (k: string) => u.searchParams.get(k) ?? '';

  if (platform === 'facebook') {
    if (host.endsWith('fb.watch')) return segs.length === 1 ? { state: 'share', platform, url: `https://fb.watch/${segs[0]}/` } : none;
    const [a, b] = segs;
    if (a === 'share') return segs.length >= 2 && segs.length <= 3 ? { state: 'share', platform, url: `https://www.facebook.com/${segs.join('/')}/` } : none;
    if (a === 'reel' && b && DIGITS.test(b)) return { state: 'ok', platform, kind: 'reel', externalId: b, url: `https://www.facebook.com/reel/${b}/`, postedBy: null };
    if (a === 'watch' && DIGITS.test(q('v'))) return { state: 'ok', platform, kind: 'video', externalId: q('v'), url: `https://www.facebook.com/watch/?v=${q('v')}`, postedBy: null };
    if ((a === 'permalink.php' || a === 'story.php') && FB_POST.test(q('story_fbid')) && DIGITS.test(q('id'))) {
      return { state: 'ok', platform, kind: 'post', externalId: `${q('id')}_${q('story_fbid')}`, url: `https://www.facebook.com/permalink.php?story_fbid=${q('story_fbid')}&id=${q('id')}`, postedBy: null };
    }
    const last = segs[segs.length - 1] ?? '';
    const page = a && !['groups', 'events', 'watch', 'share', 'photo', 'photos', 'profile.php'].includes(a) ? a : null;
    const by = page && !/^\d+$/.test(page) ? page : null;
    if (page && b === 'videos' && segs.length <= 4 && DIGITS.test(last)) return { state: 'ok', platform, kind: 'video', externalId: last, url: `https://www.facebook.com/${page}/videos/${last}/`, postedBy: by };
    if (page && b === 'posts' && segs.length <= 4 && FB_POST.test(last)) return { state: 'ok', platform, kind: 'post', externalId: last, url: `https://www.facebook.com/${page}/posts/${last}`, postedBy: by };
    return none;
  }

  if (platform === 'instagram') {
    if (segs[0] === 'share') return segs.length >= 2 && segs.length <= 3 ? { state: 'share', platform, url: `https://www.instagram.com/${segs.join('/')}/` } : none;
    const types = ['p', 'reel', 'reels', 'tv'];
    const at = types.includes(segs[0] ?? '') ? 0 : types.includes(segs[1] ?? '') ? 1 : -1;
    const code = at >= 0 ? segs[at + 1] ?? '' : '';
    if (at < 0 || !IG_CODE.test(code)) return none;
    const kind: LinkKind = segs[at] === 'p' ? 'post' : 'reel';
    return { state: 'ok', platform, kind, externalId: code, url: `https://www.instagram.com/${kind === 'post' ? 'p' : 'reel'}/${code}/`, postedBy: at === 1 ? `@${segs[0]}` : null };
  }

  const short = host.endsWith('youtu.be');
  const id = short ? segs[0] ?? '' : segs[0] === 'watch' ? q('v') : ['shorts', 'embed', 'live'].includes(segs[0] ?? '') ? segs[1] ?? '' : '';
  if (!YT_ID.test(id)) return none;
  const reel = !short && segs[0] === 'shorts';
  return { state: 'ok', platform, kind: reel ? 'reel' : 'video', externalId: id, url: reel ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, postedBy: null };
}

/**
 * The player address for a stored link, built by us from the checked address. Nothing a platform sends is
 * ever stored or put on the page. Null when the stored address no longer passes the check.
 */
export function embedSrc(link: { platform: string; url: string }, width?: number): string | null {
  const p = parseSocialLink(link.url);
  if (!p || p.state !== 'ok' || p.platform !== link.platform) return null;
  if (p.platform === 'youtube') return embedUrl(p.externalId);
  if (p.platform === 'instagram') return `${p.url}embed/`;
  const href = encodeURIComponent(p.url);
  return p.kind === 'post'
    ? `https://www.facebook.com/plugins/post.php?href=${href}&show_text=true${width ? `&width=${fbPostWidth(width)}` : ''}`
    : `https://www.facebook.com/plugins/video.php?href=${href}&show_text=false`;
}

/** The width Facebook's post player is asked to lay out at, for a card this wide. */
export const fbPostWidth = (cardWidth: number) => Math.round(Math.min(LINKS.fbPostMax, Math.max(LINKS.fbPostMin, cardWidth)));
/** How much the post player is scaled to fit: 1 when the card is wide enough, evenly smaller when it is not. Never enlarged. */
export const fbPostScale = (cardWidth: number, playerWidth: number) => (cardWidth > 0 && cardWidth < playerWidth ? cardWidth / playerWidth : 1);

export type EmbedShape = 'wide' | 'tall' | 'post' | 'measured';
/**
 * The frame an embed opens in. Facebook does not say what shape a video is, and its player crops in a frame
 * that is too short, so every Facebook video gets the tall frame (a wide one sits at the top, uncropped).
 * Instagram reports its own height once loaded.
 */
export function embedShape(platform: string, kind: string): EmbedShape {
  if (platform === 'youtube') return kind === 'reel' ? 'tall' : 'wide';
  if (platform === 'instagram') return 'measured';
  return kind === 'post' ? 'post' : 'tall';
}

/** When a link leaves the feed: 3, 7 or 30 days from now (anything else is 7). */
export function showUntil(platform: LinkPlatform, days: number, now: number): string {
  const d = LINKS.showDays.includes(days) ? days : LINKS.defaultDays;
  const ms = platform === 'youtube' ? Math.min(d * DAY, LINKS.youtubeMaxMs) : d * DAY;
  return new Date(now + ms).toISOString();
}

/** Showing in the feed: live and inside its "show until". How old the post itself is plays no part. */
export const linkShowing = (l: { status: string; show_until: string }, now: number) => l.status === 'live' && Date.parse(l.show_until) > now;

/** The "Show for" choice that matches a stored end date, for prefilling when the same post is added again. */
export function daysLeftChoice(showUntilIso: string, now: number): number {
  const left = (Date.parse(showUntilIso) - now) / DAY;
  return LINKS.showDays.find((d) => left <= d) ?? LINKS.showDays[LINKS.showDays.length - 1]!;
}

/** Edit only the owner's words. Dates, feed position and reports stay put unless "Show for" itself changes. */
export function editPickedLink<T extends { platform: LinkPlatform; headline: string; posted_by: string; show_until: string; added_at: string; reported_at: string | null; report_count: number }>(
  current: T, edit: { headline: string; postedBy: string; days: number; changeDays: boolean }, now: number,
): T {
  let end = current.show_until;
  if (edit.changeDays) {
    end = showUntil(current.platform, edit.days, now);
    // Editing words never refreshes YouTube's stored details, so it cannot extend their 30-day storage limit.
    if (current.platform === 'youtube') end = new Date(Math.min(Date.parse(end), Date.parse(current.added_at) + LINKS.youtubeMaxMs)).toISOString();
  }
  return { ...current, headline: edit.headline, posted_by: edit.postedBy, show_until: end };
}

/** The next address when resolving a share link: https, on an allowed host, or nothing. Never a private address. */
export function nextHop(location: string | null, from: string): string | null {
  if (!location) return null;
  try {
    const u = new URL(location, from);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    return HOSTS[u.hostname.toLowerCase()] ? u.toString() : null;
  } catch { return null; }
}

/**
 * One step of following an owner's Facebook share link, from the answer to one request. A redirect to a post
 * is the answer; a redirect to another share address may be asked once more; anything else (no redirect, a
 * login page, another site, a refusal) ends it and the owner is asked for the full link. Only share addresses
 * are ever requested.
 */
export function shareHop(status: number, location: string | null, from: string): { post: Extract<ParsedLink, { state: 'ok' }> } | { next: string } | null {
  if (status < 300 || status >= 400) return null;
  const next = nextHop(location, from);
  const parsed = next ? parseSocialLink(next) : null;
  if (!parsed || parsed.platform !== 'facebook') return null;
  if (parsed.state === 'ok') return { post: parsed };
  return parsed.state === 'share' && parsed.url !== from ? { next: parsed.url } : null;
}

/** Instagram's answer to the link check: 200 is there, error 24 is gone or private, anything else says nothing. */
export function instagramVerdict(status: number, body: unknown): 'ok' | 'gone' | 'unknown' {
  if (status === 200 && typeof (body as { html?: unknown } | null)?.html === 'string') return 'ok';
  return (body as { error?: { code?: number } } | null)?.error?.code === 24 ? 'gone' : 'unknown';
}

export interface FeedLink {
  id: string; platform: string; url: string; external_id: string; kind: string; headline: string; posted_by: string;
  yt_title: string | null; yt_thumbnail_url: string | null; added_at: string;
}
export type MixedSocial<S> = { type: 'link'; at: number; link: FeedLink } | { type: 'item'; at: number; item: S };

/**
 * One list for the feed's social slots: picked links (by when they were added) and followed Shorts and posts
 * (by when they were posted), newest first. A YouTube video that is both picked and a followed Short shows once, as the pick.
 */
export function mixSocial<S extends { platform: string; external_id: string; published_at: string }>(items: S[], links: FeedLink[]): MixedSocial<S>[] {
  const picked = new Set(links.filter((l) => l.platform === 'youtube').map((l) => l.external_id));
  const seen = new Set<string>();
  const out: MixedSocial<S>[] = [];
  for (const link of links) {
    const k = `${link.platform}:${link.external_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ type: 'link', at: Date.parse(link.added_at), link });
  }
  for (const item of items) if (!(item.platform === 'youtube' && picked.has(item.external_id))) out.push({ type: 'item', at: Date.parse(item.published_at), item });
  return out.sort((a, b) => b.at - a.at);
}
