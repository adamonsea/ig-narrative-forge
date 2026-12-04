/**
 * Own content (stage 1): a feed owner's own site, set per source (`content_sources.is_own`).
 * Pure rules here; callers do the I/O. Everything is a no-op unless FEATURES.ownContent is on
 * and the source is Own, so every other source takes the exact existing path.
 */
import { FEATURES } from './parked-features.ts';

export interface OwnSource { id: string; topicId: string; host: string; path: string; mode: 'as_written' | 'summarise' }

const FEED_TAIL = /\/(feed|rss|atom)(\.xml)?\/?$|\/(feed|rss|index)\.(xml|rss)$|\/rss\/?$/i;

/** The address an Own source covers: the owner's address minus any trailing feed file, always ending in "/". */
export function ownScope(address: string): { host: string; path: string } | null {
  try {
    const u = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
    let path = u.pathname.replace(FEED_TAIL, '/');
    if (!path.endsWith('/')) path = path.replace(/[^/]*$/, '');
    // Category/tag feeds list posts that live elsewhere on the blog (WordPress: /news/category/x/ lists /news/2026/...).
    path = path.replace(/\/(category|tag|topics?)\/.*$/i, '/');
    return { host: u.hostname.replace(/^www\./, '').toLowerCase(), path: path || '/' };
  } catch { return null; }
}

/** True when an article link sits under the Own address (same site, same path prefix). */
export function underOwnScope(articleUrl: string | null | undefined, scope: { host: string; path: string }): boolean {
  if (!articleUrl) return false;
  try {
    const u = new URL(articleUrl);
    if (u.hostname.replace(/^www\./, '').toLowerCase() !== scope.host) return false;
    return scope.path === '/' || u.pathname.startsWith(scope.path) && u.pathname.length > scope.path.length;
  } catch { return false; }
}

/** A snippet is thin when missing, short, or cut off mid-sentence. */
export function isThinSnippet(body: string | null | undefined): boolean {
  const t = (body || '').trim();
  if (t.split(/\s+/).filter(Boolean).length < 40) return true;
  return /(\[…\]|\[\.\.\.\]|…|\.\.\.)$/.test(t);
}

/** First real paragraph and lead picture from an article page (og:image first). */
export function pageLead(html: string): { image: string | null; paragraph: string | null } {
  const og = html.match(/<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  const scope = html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html;
  let paragraph: string | null = null;
  for (const m of scope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
    const text = (m[1] ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, '’').replace(/\s+/g, ' ').trim();
    if (text.split(' ').length >= 20) { paragraph = text; break; }
  }
  return { image: og?.[1] ?? null, paragraph };
}

/** Loads the source's Own settings, or null (flag off, not Own, or another feed's source). */
export async function loadOwnSource(supabase: any, sourceId: string | undefined, topicId: string): Promise<OwnSource | null> {
  if (!FEATURES.ownContent || !sourceId) return null;
  const { data } = await supabase.from('content_sources')
    .select('id, topic_id, is_own, own_mode, own_path, feed_url').eq('id', sourceId).maybeSingle();
  if (!data?.is_own || data.topic_id !== topicId) return null;
  const scope = ownScope(data.own_path || data.feed_url || '');
  if (!scope) return null;
  return { id: data.id, topicId, host: scope.host, path: scope.path, mode: data.own_mode === 'summarise' ? 'summarise' : 'as_written' };
}
