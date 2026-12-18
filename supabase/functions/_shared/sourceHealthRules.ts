// Pure rules for the daily source health check. No I/O, so every verdict is testable.
// Measured only from the live pipeline (topic_articles for news, events for events sources).

import { eventSourceNeedsReview, isReaderFault } from './eventSourceFailures.ts';

export type SourceState = 'healthy' | 'quiet' | 'broken';
export type BrokenKind = 'site' | 'curatr';

const DAY = 86_400_000;
export const RECENT_ERROR_DAYS = 3;
export const NEW_SOURCE_GRACE_DAYS = 7;

/** Median gap in days between distinct arrival days in the window (1 when too few points). */
export function medianGapDays(arrivals: number[]): number {
  const days = [...new Set(arrivals.map((t) => Math.floor(t / DAY)))].sort((a, b) => a - b);
  if (days.length < 2) return 0;
  const gaps = days.slice(1).map((d, i) => d - days[i]!).sort((a, b) => a - b);
  const m = gaps.length >> 1;
  return gaps.length % 2 ? gaps[m]! : (gaps[m - 1]! + gaps[m]!) / 2;
}

/** Our own code faults, as opposed to the site being down, blocked or changed. */
const CURATR_BUG = /(typeerror|referenceerror|syntaxerror|rangeerror|invalid url|is not a function|cannot read propert|undefined is not|is not defined|failed to check seen urls|relation .* does not exist|column .* does not exist|permission denied|pgrst|violates|worker_limit|boot_error|internal server error from curatr)/i;
export function brokenKind(error: string): BrokenKind {
  return isReaderFault(error) || CURATR_BUG.test(error) ? 'curatr' : 'site';
}

export interface SourceSignals {
  now: number;
  createdAt: number | null;
  /** Arrival times (ms) over the last 30 days. */
  arrivals: number[];
  /** Most recent error text and when it happened (null when none recorded). */
  error: string | null;
  errorAt: number | null;
  /** Times (ms) the gather code changed; see gatherChanges.ts. */
  codeChanges?: number[];
}

/** Silence after a code change, beyond which a previously normal source counts as a Curatr bug. */
export const AFTER_CHANGE_DAYS = 2;
export const MIN_RHYTHM_DAYS = 3;

/** The change after which a source that was arriving normally went silent for 2+ days, if any. */
export function stoppedAfterChange(now: number, arrivals: number[], changes: number[] = []): number | null {
  for (const c of [...changes].sort((a, b) => b - a)) {
    if ((now - c) / DAY <= AFTER_CHANGE_DAYS) continue;
    if (arrivals.some((t) => t >= c)) return null;
    const before = arrivals.filter((t) => t < c && c - t <= 14 * DAY);
    // A rhythm needs arrivals on 3+ separate days; one setup batch is not a rhythm.
    if (new Set(before.map((t) => Math.floor(t / DAY))).size < MIN_RHYTHM_DAYS) return null;
    const gap = medianGapDays(before);
    const silent = (now - Math.max(...before)) / DAY;
    return silent > quietAfterDays(gap) && (c - Math.max(...before)) / DAY <= quietAfterDays(gap) ? c : null;
  }
  return null;
}

export interface SourceVerdict {
  state: SourceState;
  broken_kind: BrokenKind | null;
  normal_gap_days: number;
  last_arrival_at: number | null;
  detail: string;
}

/** Allowed silence before a source counts as quiet: twice its normal gap, at least 2 days. */
export function quietAfterDays(gap: number): number {
  return Math.max(2, gap * 2);
}

export function judgeSource(s: SourceSignals): SourceVerdict {
  const gap = medianGapDays(s.arrivals);
  const last = s.arrivals.length ? Math.max(...s.arrivals) : null;
  const sinceLast = last === null ? Infinity : (s.now - last) / DAY;
  const arrivingAsNormal = sinceLast <= quietAfterDays(gap);
  const isNew = s.createdAt !== null && (s.now - s.createdAt) / DAY < NEW_SOURCE_GRACE_DAYS;
  const recentError = !!s.error && s.errorAt !== null && (s.now - s.errorAt) / DAY <= RECENT_ERROR_DAYS
    && (last === null || s.errorAt > last);
  const base = { normal_gap_days: gap, last_arrival_at: last };

  if (recentError && !arrivingAsNormal) {
    const kind = brokenKind(s.error!);
    return { ...base, state: 'broken', broken_kind: kind, detail: s.error!.slice(0, 300) };
  }
  const change = arrivingAsNormal ? null : stoppedAfterChange(s.now, s.arrivals, s.codeChanges);
  if (change !== null) {
    return { ...base, state: 'broken', broken_kind: 'curatr', detail: `Went quiet after a gather change on ${new Date(change).toISOString().slice(0, 10)}; cause not yet checked` };
  }
  if (arrivingAsNormal || (last === null && isNew)) {
    return { ...base, state: 'healthy', broken_kind: null, detail: last === null ? 'New source' : 'Arriving as normal' };
  }
  const silent = last === null ? 'Nothing in 30 days' : `Nothing new for ${Math.floor(sinceLast)} days`;
  return { ...base, state: 'quiet', broken_kind: null, detail: gap ? `${silent} (normally every ${gap} days)` : silent };
}

/** Events have durable upcoming inventory: repeated read errors are broken, one failed check or silence is not. */
export function judgeEventSource(s: SourceSignals, upcoming: number, failures = 0): SourceVerdict {
  const gap = medianGapDays(s.arrivals);
  const last = s.arrivals.length ? Math.max(...s.arrivals) : null;
  const recentError = !!s.error && s.errorAt !== null && (s.now - s.errorAt) / DAY <= RECENT_ERROR_DAYS;
  // Our reader failing is ours to check from the first time, whatever the source's own failure count.
  if (recentError && isReaderFault(s.error)) {
    return { normal_gap_days: gap, last_arrival_at: last, state: 'broken', broken_kind: 'curatr', detail: s.error!.slice(0, 300) };
  }
  if (recentError && eventSourceNeedsReview(failures, upcoming, true)) {
    const kind = brokenKind(s.error!);
    return { normal_gap_days: gap, last_arrival_at: last, state: 'broken', broken_kind: kind, detail: s.error!.slice(0, 300) };
  }
  if (upcoming > 0) {
    return { normal_gap_days: gap, last_arrival_at: last, state: 'healthy', broken_kind: null, detail: `${upcoming} upcoming in the feed` };
  }
  return judgeSource({ ...s, error: null, errorAt: null });
}

export interface FeedTemp {
  arrived_24h: number;
  arrived_7d: number;
  normal_24h: number;
  normal_7d: number;
  below_normal: boolean;
}

/** Feed arrivals vs its own normal (average daily over the 30 days before this week). */
export function feedTemperature(now: number, arrivals: number[]): FeedTemp {
  const a24 = arrivals.filter((t) => now - t <= DAY).length;
  const a7 = arrivals.filter((t) => now - t <= 7 * DAY).length;
  const prior = arrivals.filter((t) => now - t > 7 * DAY && now - t <= 37 * DAY).length;
  const perDay = prior / 30;
  const normal7 = Math.round(perDay * 7 * 10) / 10;
  // Below normal: under half its usual week, only for feeds that normally get at least 3 a week.
  return {
    arrived_24h: a24, arrived_7d: a7,
    normal_24h: Math.round(perDay * 10) / 10, normal_7d: normal7,
    below_normal: normal7 >= 3 && a7 < normal7 / 2,
  };
}

/** Items that should trigger a daily email: present now and never emailed before. */
export function newAlertKeys(current: string[], alreadySent: Set<string>): string[] {
  return current.filter((k) => !alreadySent.has(k));
}

/** Split a list into chunks (used for seen-URL lookups so long link lists never fail). */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
