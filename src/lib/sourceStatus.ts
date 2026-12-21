/**
 * The one status a source shows on its card: only the most pressing, and nothing when it's fine.
 * Pure rules (tested in src/test/sourceStatus.test.ts), fed only by the guarded `get_topic_source_value`,
 * shared by the Sources page, the gather summary and the Desk's "sources need a look" line.
 */
import { CHECK_STALE_MS } from './sourceCheck';
import { creditsLabel, isLowValue, medianCostPerKept, type SourceValue } from './sourceValue';
import { quietGapDays, rhythmLabel } from './sourceRhythm';
import type { SourceHealth } from './sourceHealth';

export type SourceStatusKey = 'checking' | 'cant_read' | 'off_topic' | 'low_value' | 'quiet';
export interface FilteredItem { title: string; url: string }
export interface SourceRead { at: string; found: number; new: number; stored: number; off: number; error?: string | null; items?: FilteredItem[] | null }
export interface SourceStatus { key: SourceStatusKey; label: string; sentence: string; tone: SourceHealth; items?: FilteredItem[] }

/** How many reads in a row decide Can't read and Off-topic. A newer source is judged on the reads it has. */
export const STATUS_READS = 3;
/** The statuses the Desk counts as needing a look. Checking and Quiet never do. */
export const NEEDS_A_LOOK: SourceStatusKey[] = ['cant_read', 'off_topic', 'low_value'];
export const needsALook = (s: SourceStatus | null | undefined) => !!s && NEEDS_A_LOOK.includes(s.key);
export const PREMIUM_TIP = 'Read with a premium reader, which uses credits.';

const failedRead = (r: SourceRead) => !!r.error && !(r.found > 0) && !(r.stored > 0);
const shortDate = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }).format(new Date(iso));

export function isPremium(v: Pick<SourceValue, 'first_check' | 'last_method' | 'last_ai_pages'>): boolean {
  return !!v.first_check?.firecrawlUsed || v.first_check?.method === 'firecrawl' || (v.last_ai_pages ?? 0) > 0 || /ai-extract|firecrawl/.test(v.last_method ?? '');
}

/** Priority: Checking, Can't read, Off-topic, Low value, Quiet. Null = fine, so the card shows nothing. */
export function sourceStatus(v: SourceValue, median: number | null, now: number): SourceStatus | null {
  const check = v.first_check;
  if (check?.state === 'checking' && now - Date.parse(check.at) <= CHECK_STALE_MS) {
    return { key: 'checking', label: 'Checking', sentence: 'Checking this source.', tone: 'new' };
  }

  const reads = v.reads ?? [];
  const recent = reads.slice(0, STATUS_READS);
  const neverFound = !reads.some((r) => r.found > 0 || r.stored > 0);
  const allFailed = recent.length > 0 && recent.every(failedRead);
  if (v.needs_review || allFailed || (check?.outcome === 'unreadable' && neverFound)) {
    const blocked = (check?.outcome === 'unreadable' && !!check.firecrawlUsed) || recent.some((r) => r.error === 'all_methods_failed');
    const nothing = v.kind === 'events' ? "We couldn't find events on this page." : "We couldn't find articles on this page.";
    return { key: 'cant_read', label: "Can't read", sentence: blocked ? 'This site blocks automatic reading.' : nothing, tone: 'failing' };
  }

  // Reads that found something new: off-topic when every one of them was filtered out for relevance.
  const found = reads.filter((r) => r.new > 0 || r.off > 0).slice(0, STATUS_READS);
  if (found.length > 0 && found.every((r) => r.stored === 0 && r.off > 0)) {
    const seen = new Set<string>();
    const items = found.flatMap((r) => r.items ?? []).filter((i) => i?.url && i.title && !seen.has(i.url) && !!seen.add(i.url)).slice(0, 5);
    return { key: 'off_topic', label: 'Off-topic', sentence: "Finds articles, but none match your feed's topics.", tone: 'quiet', items };
  }

  if (isLowValue(v, median)) {
    const used = `Used ${creditsLabel(v.credits)}`;
    return { key: 'low_value', label: 'Low value', sentence: v.kept === 0 ? `${used}, kept nothing in 30 days.` : `${used} for ${v.kept} kept in 30 days.`, tone: 'quiet' };
  }

  const gap = quietGapDays(v.quiet_reads, v.last_new_at, now, { listing: v.listing });
  if (gap) {
    const since = v.last_new_at ? `Nothing new since ${shortDate(v.last_new_at)}.` : 'Nothing new yet.';
    return { key: 'quiet', label: 'Quiet', sentence: `${since} Checked ${rhythmLabel(gap)}.`, tone: 'new' };
  }
  return null;
}

export const statusKey = (kind: string, id: string) => `${kind}:${id}`;

/** Every switched-on source's status for a feed; value is judged against the sources still switched on. */
export function feedStatuses(values: SourceValue[], now: number): Map<string, SourceStatus | null> {
  const live = values.filter((v) => v.is_active !== false);
  const median = medianCostPerKept(live);
  return new Map(live.map((v) => [statusKey(v.kind, v.source_id), sourceStatus(v, median, now)]));
}

export const needALookCount = (values: SourceValue[], now: number) => [...feedStatuses(values, now).values()].filter(needsALook).length;
export const needALookLine = (n: number) => (n === 1 ? '1 source needs a look' : `${n} sources need a look`);

export type SummaryKey = 'new' | 'off_topic' | 'cant_read';
export interface SummaryPart { key: SummaryKey; text: string; ids: string[] }
export interface GatherSummary { lead: string | null; parts: SummaryPart[] }

/** "3 new · 5 off-topic · 2 can't read" from the reads a Gather made; zero new still says why. Null when it read nothing. */
export function gatherSummary(values: SourceValue[], since: string | null | undefined): GatherSummary | null {
  const from = since ? Date.parse(since) : NaN;
  if (!Number.isFinite(from)) return null;
  const tally = { new: 0, off_topic: 0, cant_read: 0 };
  const ids: Record<SummaryKey, string[]> = { new: [], off_topic: [], cant_read: [] };
  let read = 0;
  for (const v of values) {
    if (v.kind !== 'news' || v.is_active === false) continue;
    const runs = (v.reads ?? []).filter((r) => Date.parse(r.at) >= from);
    if (runs.length === 0) continue;
    read++;
    const stored = runs.reduce((n, r) => n + r.stored, 0);
    const off = runs.reduce((n, r) => n + r.off, 0);
    if (stored > 0) { tally.new += stored; ids.new.push(v.source_id); }
    if (off > 0) { tally.off_topic += off; ids.off_topic.push(v.source_id); }
    if (stored === 0 && failedRead(runs[0]!)) { tally.cant_read += 1; ids.cant_read.push(v.source_id); }
  }
  if (read === 0) return null;
  const parts: SummaryPart[] = [];
  if (tally.new > 0) parts.push({ key: 'new', text: `${tally.new} new`, ids: ids.new });
  if (tally.off_topic > 0) parts.push({ key: 'off_topic', text: `${tally.off_topic} off-topic`, ids: ids.off_topic });
  if (tally.cant_read > 0) parts.push({ key: 'cant_read', text: `${tally.cant_read} can't read`, ids: ids.cant_read });
  return { lead: tally.new > 0 ? null : 'Nothing new', parts };
}
