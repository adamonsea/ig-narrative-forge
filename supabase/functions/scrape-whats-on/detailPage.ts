/**
 * Full descriptions from an event's own page, when the listing cuts them off ("…").
 * Used only on feeds with captions on. Same-site pages only, robots.txt respected,
 * and the page text must begin like the listing's own excerpt, so it is the same event's
 * wording, copied — never rewritten.
 */
import { decodeEntities, normaliseForMatch } from './extract.ts';
import { allowedByRobots, isPublicHttpUrl } from './read.ts';

const MAX_PAGES = 80;
const CONCURRENCY = 6;
const MAX_CHARS = 2000;

export const cutOff = (d: string | null | undefined) => /(\.\.\.|…)\s*$/.test((d ?? '').trim());

const text = (h: string) => decodeEntities(h.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The event body's paragraphs (WordPress entry container), before credits/extra info. */
export function fullDescriptionFrom(html: string, excerpt: string): string | null {
  const start = html.search(/class=["']?(entry-container|entry-content)\b/i);
  if (start < 0) return null;
  let body = html.slice(start, start + 60_000);
  const stop = body.search(/class=["']?(event__extra-info|event__credits|section-title--venue|post__share)\b/i);
  if (stop > 0) body = body.slice(0, stop);
  const paras = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => text(m[1])).filter((p) => p.length > 1);
  if (!paras.length) return null;
  let out = '';
  for (const p of paras) {
    if ((out ? out.length + 2 : 0) + p.length > MAX_CHARS) break;
    out = out ? `${out}\n\n${p}` : p;
  }
  if (!out) return null;
  // Same event: the page must start the way the listing's excerpt does
  const head = normaliseForMatch(excerpt.replace(/(\.\.\.|…)\s*$/, '')).slice(0, 60);
  return head && normaliseForMatch(out).startsWith(head) ? out : null;
}

/** url → full description, for listings whose excerpt was cut off. */
export async function fetchFullDescriptions(items: { url: string; excerpt: string }[], siteUrl: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let host: string;
  try { host = new URL(siteUrl).hostname.replace(/^www\./, ''); } catch { return out; }
  const todo = items.filter((i) => {
    try { return isPublicHttpUrl(i.url) && new URL(i.url).hostname.replace(/^www\./, '') === host; } catch { return false; }
  }).slice(0, MAX_PAGES);
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < todo.length) {
      const item = todo[next++]!;
      try {
        if (!(await allowedByRobots(item.url))) continue;
        const r = await fetch(item.url, { redirect: 'follow', signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CuratrEvents/1.0; +https://curatr.pro)', Accept: 'text/html' } });
        if (!r.ok) { await r.body?.cancel(); continue; }
        const full = fullDescriptionFrom((await r.text()).slice(0, 1_500_000), item.excerpt);
        if (full) out.set(item.url, full);
      } catch { /* keep the excerpt */ }
    }
  }));
  return out;
}

// ---------- picture and short description from the event's own page ----------

const metaContent = (html: string, key: string): string | null => {
  const re = new RegExp(`<meta\\b[^>]*(?:property|name)=["']?${key}["']?[^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  const c = tag?.match(/content=["']([^"']*)["']/i)?.[1] ?? tag?.match(/content=([^\s>]+)/i)?.[1];
  return c ? decodeEntities(c).trim() || null : null;
};

const bodyOf = (html: string) => {
  const b = html.slice(Math.max(0, html.search(/<body\b/i)));
  return b.replace(/<(script|style|noscript|header|nav|footer|form)\b[\s\S]*?<\/\1>/gi, ' ');
};

/** Site-wide picture and text from the listings page, so they're never taken as an event's own. */
export function siteDefaults(listingHtml: string): { image: string | null; description: string | null; paras: Set<string> } {
  const paras = new Set([...bodyOf(listingHtml).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => normaliseForMatch(text(m[1]))).filter((p) => p.length > 20));
  return { image: metaContent(listingHtml, 'og:image'), description: metaContent(listingHtml, 'og:description') ?? metaContent(listingHtml, 'description'), paras };
}

/**
 * The event page's own picture and description, copied as published (never rewritten).
 * Picture: og:image, else the first content image; description: the page's own summary,
 * else its first real paragraph. Anything that is also the site's default or appears on the
 * listings page (site-wide text) is ignored.
 */
export function eventPageExtras(html: string, pageUrl: string, site: ReturnType<typeof siteDefaults>): { image: string | null; description: string | null } {
  const abs = (u: string | null) => { try { return u ? new URL(u, pageUrl).toString() : null; } catch { return null; } };
  const same = (a: string | null, b: string | null) => !!a && !!b && abs(a) === abs(b);
  const body = bodyOf(html);
  let image = abs(metaContent(html, 'og:image'));
  if (!image || same(image, site.image)) {
    image = null;
    for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
      const src = m[0].match(/\ssrc=["']?([^"'\s>]+)/i)?.[1];
      if (!src || /\.svg(\?|$)|logo|icon|avatar|sprite|placeholder/i.test(src) || src.startsWith('data:')) continue;
      const wide = /\s(\d{3,4})w\b/.exec(m[0]?.match(/srcset=["']([^"']+)/i)?.[1] ?? '');
      if (/\/uploads\//i.test(src) || (wide && Number(wide[1]) >= 600)) { image = abs(src); break; }
    }
  }
  let description = metaContent(html, 'og:description') ?? metaContent(html, 'description');
  if (description && (description === site.description || description.length < 40)) description = null;
  if (!description) {
    for (const m of body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      const p = text(m[1]);
      if (p.length >= 80 && !site.paras.has(normaliseForMatch(p))) { description = p.slice(0, MAX_CHARS); break; }
    }
  }
  return { image, description };
}

/** url → picture/description, for events whose listing gave neither but which have their own page. */
export async function fetchEventPageExtras(urls: string[], siteUrl: string, listingHtml: string): Promise<Map<string, { image: string | null; description: string | null }>> {
  const out = new Map<string, { image: string | null; description: string | null }>();
  let host: string;
  try { host = new URL(siteUrl).hostname.replace(/^www\./, ''); } catch { return out; }
  const site = siteDefaults(listingHtml);
  const todo = [...new Set(urls)].filter((u) => {
    try { return isPublicHttpUrl(u) && new URL(u).hostname.replace(/^www\./, '') === host; } catch { return false; }
  }).slice(0, MAX_PAGES);
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < todo.length) {
      const url = todo[next++]!;
      try {
        if (!(await allowedByRobots(url))) continue;
        const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CuratrEvents/1.0; +https://curatr.pro)', Accept: 'text/html' } });
        if (!r.ok) { await r.body?.cancel(); continue; }
        const x = eventPageExtras((await r.text()).slice(0, 1_500_000), url, site);
        if (x.image || x.description) out.set(url, x);
      } catch { /* leave as listed */ }
    }
  }));
  return out;
}
