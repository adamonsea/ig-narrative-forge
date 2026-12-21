/**
 * How often a quiet source is read (pure rules, one setting), for news and events alike.
 * A read that works but brings nothing new is QUIET, never a failure. After enough quiet scheduled
 * reads in a row the gap between scheduled reads grows; anything new puts the source straight back
 * on the normal schedule. A source that brought something new recently is never read less, and an
 * owner's own Gather always reads at once. No feed or source knowledge: the caller passes counts in.
 * Re-exported in src/lib/sourceRhythm.ts; checked by src/test/sourceRhythm.test.ts.
 */
export const QUIET_BACKOFF = {
  /** Quiet scheduled reads in a row before the gap starts to grow. */
  after: 6,
  /** Scheduled reads spent on each step before moving to the next. */
  readsPerStep: 3,
  /** Days between scheduled reads at each step; the last is the floor. */
  stepDays: [1, 3, 7, 30],
  /** A source with anything new in this many days stays on the normal schedule whatever its quiet count. */
  producingDays: 14,
  /** An events source with events still coming up is read at least this often, so changes to them are caught. */
  listingMaxDays: 1,
} as const;

const DAY = 86_400_000;
export type ReadOutcome = 'new' | 'quiet' | 'failed';
export interface RhythmOptions { /** an events source with events still coming up */ listing?: boolean }

/** Days between scheduled reads; 0 = the normal schedule. */
export function quietGapDays(quietReads: number, lastNewAt: string | null | undefined, now: number, o: RhythmOptions = {}, s = QUIET_BACKOFF): number {
  const n = Math.max(0, Math.floor(Number(quietReads) || 0));
  if (n < s.after) return 0;
  const last = lastNewAt ? Date.parse(lastNewAt) : NaN;
  if (Number.isFinite(last) && now - last < s.producingDays * DAY) return 0;
  const step = Math.min(s.stepDays.length - 1, Math.floor((n - s.after) / s.readsPerStep));
  const days = s.stepDays[step]!;
  return o.listing ? Math.min(days, s.listingMaxDays) : days;
}

export interface RhythmState { quiet_reads: number; last_new_at: string | null; next_check_after: string | null }

/**
 * The state to store after a read. `scheduled` = one of our own timed reads (an owner's Gather
 * never adds to the quiet count). A failed read changes nothing here: failures have their own rules.
 */
export function rhythmAfterRead(prev: { quiet_reads?: number | null; last_new_at?: string | null; next_check_after?: string | null }, outcome: ReadOutcome, scheduled: boolean, now: number, o: RhythmOptions = {}, s = QUIET_BACKOFF): RhythmState {
  const quiet = Math.max(0, Number(prev.quiet_reads) || 0);
  const lastNew = prev.last_new_at ?? null;
  if (outcome === 'new') return { quiet_reads: 0, last_new_at: new Date(now).toISOString(), next_check_after: null };
  if (outcome === 'failed') return { quiet_reads: quiet, last_new_at: lastNew, next_check_after: prev.next_check_after ?? null };
  // An owner's Gather that finds nothing new leaves the rhythm as it was (and clears any wait that is not a quiet one).
  if (!scheduled) return { quiet_reads: quiet, last_new_at: lastNew, next_check_after: quietGapDays(quiet, lastNew, now, o, s) ? prev.next_check_after ?? null : null };
  const next = quiet + 1;
  const gap = quietGapDays(next, lastNew, now, o, s);
  // An hour short of the gap, so the wait ends before the same scheduled run comes round again.
  return { quiet_reads: next, last_new_at: lastNew, next_check_after: gap ? new Date(now + gap * DAY - 3_600_000).toISOString() : null };
}

/** Scheduled reads skip a source until its wait is over; an owner's Gather never asks. */
export function dueForScheduledRead(nextCheckAfter: string | null | undefined, now: number): boolean {
  const t = nextCheckAfter ? Date.parse(nextCheckAfter) : NaN;
  return !Number.isFinite(t) || t <= now;
}

const LABELS: Record<number, string> = { 1: 'daily', 3: 'every 3 days', 7: 'weekly', 30: 'monthly' };
export const rhythmLabel = (days: number) => LABELS[days] ?? `every ${days} days`;

/** The line for a source's information tooltip, or null on the normal schedule. */
export function rhythmLine(quietReads: number, lastNewAt: string | null | undefined, now: number, o: RhythmOptions = {}, s = QUIET_BACKOFF): string | null {
  const gap = quietGapDays(quietReads, lastNewAt, now, o, s);
  if (!gap) return null;
  const last = lastNewAt ? new Date(lastNewAt) : null;
  const since = last && !Number.isNaN(last.getTime())
    ? `nothing new since ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }).format(last)}`
    : 'nothing new yet';
  return `Checked ${rhythmLabel(gap)}: ${since}`;
}
