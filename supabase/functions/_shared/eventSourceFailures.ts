// Pure rules for failed event-source checks: when one needs the owner, and how long to wait
// before visiting a site that blocked us. No I/O. Mirrored in SQL by event_source_needs_review().

export const FAILURES_FOR_REVIEW = 3;
/** With nothing from the source in the feed, two failed checks in a row are enough. */
export const FAILURES_FOR_REVIEW_WHEN_EMPTY = 2;

const HOUR = 3_600_000;
/** Just under a day, so the wait ends before the same scheduled run a day later. */
export const BLOCKED_WAIT_HOURS = 23;
export const MAX_BLOCKED_WAIT_HOURS = 95;

export function eventSourceNeedsReview(failures: number | null | undefined, upcoming: number, hasError: boolean): boolean {
  const n = Number(failures) || 0;
  if (!hasError) return false;
  return n >= FAILURES_FOR_REVIEW || (n >= FAILURES_FOR_REVIEW_WHEN_EMPTY && upcoming === 0);
}

/** The site refused or throttled the visit (as opposed to being down, moved or unreadable). */
export function isBlockedRead(error: string | null | undefined): boolean {
  return /\b(401|403|429)\b|forbidden|too many requests|access denied|rate.?limit/i.test(error ?? '');
}

/** Hours to stay away after the nth blocked check in a row: about 1 day, 2 days, then 4 days at most. */
export function blockedWaitHours(failures: number): number {
  const n = Math.max(1, Math.floor(failures));
  return Math.min(MAX_BLOCKED_WAIT_HOURS, 24 * 2 ** (n - 1) - 1);
}

/** Our own reading step failed after the site answered normally: never the site's fault, never the owner's to fix. */
export const READER_PAUSED = 'Our reader is paused. Nothing is wrong with this page.';
export const READER_FAILED = 'Our reader failed. Nothing is wrong with this page.';
/** The wording used before reader faults were told apart from site faults; still on older rows. */
const LEGACY_READER_FAULT = 'This page could not be checked';

export function isReaderFault(error: string | null | undefined): boolean {
  return error === READER_PAUSED || error === READER_FAILED || (error ?? '').startsWith(LEGACY_READER_FAULT);
}

/** Paused = the reading service refused us (spending limit, credits, rate limit); anything else is a failure. */
export function readerFaultMessage(status: number | null, detail: string): string {
  const refused = status === 402 || status === 403 || status === 429
    || /credit|payment|spending|hard_block|quota|rate.?limit/i.test(detail);
  return refused ? READER_PAUSED : READER_FAILED;
}

export interface FailureState {
  consecutive_failures: number;
  /** ISO time before which scheduled checks skip this source; null for the normal rhythm. */
  next_check_after: string | null;
}

/** What to store after a check: a clean read resets everything, a blocked one backs off. */
export function failureStateAfterCheck(previousFailures: number | null | undefined, error: string | null | undefined, now: number): FailureState {
  if (!error) return { consecutive_failures: 0, next_check_after: null };
  // Our own fault says nothing about the site: it never counts towards review and never backs off.
  if (isReaderFault(error)) return { consecutive_failures: Number(previousFailures) || 0, next_check_after: null };
  const failures = (Number(previousFailures) || 0) + 1;
  return {
    consecutive_failures: failures,
    next_check_after: isBlockedRead(error) ? new Date(now + blockedWaitHours(failures) * HOUR).toISOString() : null,
  };
}
