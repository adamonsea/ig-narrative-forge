/**
 * Tracked links: a feed address opened with ?ref=<tag> (a printed QR code, a named link).
 * The tag is read once when the page loads and kept in memory only, so it survives the address
 * changing or a story opening before the reader's first touch. It is sent once, after the shared
 * reader gate, and the server keeps it only if that tag is registered on that feed.
 */
import { supabase } from '@/integrations/supabase/client';
import { handleToInternal } from './feedHandle';
import { isExcludedBrowser } from './filmPlays';
import { getVisitorId, onReaderTrackable } from './visitorIdentity';

const TAG = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const FEED = /^\/feed\/(?:topic\/)?([^/]+)/;

export interface LinkArrival { feed: string; tag: string }

/** Pure: the feed handle and tag in an address, or null when it is not a tagged feed address. */
export function linkArrivalFrom(pathname: string, search: string): LinkArrival | null {
  const match = FEED.exec(handleToInternal(pathname) ?? pathname);
  const raw = new URLSearchParams(search).get('ref');
  if (!match?.[1] || !raw) return null;
  const tag = raw.trim().toLowerCase();
  if (!TAG.test(tag)) return null;
  let feed: string;
  try { feed = decodeURIComponent(match[1]).toLowerCase(); } catch { return null; }
  return /^[a-z0-9_-]{1,100}$/.test(feed) ? { feed, tag } : null;
}

// Read before the app starts, so nothing later in the visit can lose it.
const landed: LinkArrival | null =
  typeof window === 'undefined' ? null : linkArrivalFrom(window.location.pathname, window.location.search);
let started = false;

/** Call once from the root. Does nothing, and sends nothing, for a visit without a tag. */
export function startLinkArrival(): void {
  if (started || !landed) return;
  started = true;
  const { feed, tag } = landed;
  onReaderTrackable(() => {
    if (isExcludedBrowser()) return;
    void (supabase.rpc as any)('record_link_arrival', { p_feed: feed, p_tag: tag, p_visitor_id: getVisitorId('visitor') })
      .then(() => {}, () => {});
  });
}
