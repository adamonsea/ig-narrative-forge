/**
 * A new source's first check, as one quiet line on its row. Pure rules (tested in sourceCheck.test.ts).
 * The check is saved on the feed's link to the source (`topic_sources.source_config.first_check`) and read
 * with the last gather through the guarded `get_topic_source_value`.
 */
export interface FirstCheck {
  state: 'checking' | 'done';
  at: string;
  outcome?: 'connected' | 'partial' | 'unreadable' | undefined;
  method?: string | undefined;
  firecrawlUsed?: boolean | undefined;
  rssUrl?: string | null | undefined;
  tried?: string[] | undefined;
  events?: boolean | undefined;
}
export interface LastRead { method?: string | null | undefined; error?: string | null | undefined; aiPages?: number | null | undefined }
export interface CheckLine { state: 'checking' | 'fine' | 'premium' | 'headlines' | 'events' | 'unreadable'; text: string; reason?: string }

/** A check still "checking" after this long was interrupted (tab closed), so it stops showing. */
export const CHECK_STALE_MS = 3 * 60_000;
/** The line shows for a source's first day; after that its normal health takes over. */
export const CHECK_SHOWN_MS = 24 * 3_600_000;

const BLOCKS = 'This site blocks automatic reading.';

export function checkLine(check: FirstCheck | null | undefined, last: LastRead | null | undefined, now: number): CheckLine | null {
  if (!check?.at) return null;
  const age = now - Date.parse(check.at);
  if (!Number.isFinite(age) || age > CHECK_SHOWN_MS) return null;
  if (check.state === 'checking') return age <= CHECK_STALE_MS ? { state: 'checking', text: 'Checking this source…' } : null;
  const cantRead = "We can't read this site";
  if (last?.error === 'all_methods_failed') return { state: 'unreadable', text: cantRead, reason: BLOCKS };
  if (check.outcome === 'unreadable') {
    return { state: 'unreadable', text: cantRead, reason: check.firecrawlUsed ? BLOCKS : "We couldn't find stories to read on this page." };
  }
  if (check.events) return { state: 'events', text: "Looks like a what's-on page", reason: 'Add it as an events source instead.' };
  if (!check.outcome && !last?.method) return null;
  const premium = check.firecrawlUsed || check.method === 'firecrawl' || (last?.aiPages ?? 0) > 0 || /ai-extract/.test(last?.method ?? '');
  if (premium) return { state: 'premium', text: 'Premium reading' };
  if (check.outcome === 'partial') return { state: 'headlines', text: 'Reads headlines only' };
  return { state: 'fine', text: 'Reads fine' };
}
