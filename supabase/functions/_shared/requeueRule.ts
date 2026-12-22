/**
 * When Autopilot may put a news item back in the writing queue. Pure rule, no I/O.
 * An item is settled once it has a story, a job in progress, or a job that ended in a deliberate skip
 * (a repeat of a story already live, or family-safe). Settled items are never queued again by Autopilot;
 * a failed job is not settled, so real failures still retry. The owner can always queue by hand.
 * Re-exported in src/lib/requeueRule.ts; checked by src/test/requeueRule.test.ts.
 */
export interface RequeueInput {
  hasStory: boolean;
  /** A pending or processing job exists. */
  activeJob: boolean;
  /** The last job finished as a deliberate skip (`result_data.skipped`). */
  skippedBefore: boolean;
  /** The owner asked for this item themselves: a past skip never blocks it. */
  byHand?: boolean | undefined;
}

export function mayQueueAgain(i: RequeueInput): boolean {
  if (i.hasStory || i.activeJob) return false;
  return i.byHand ? true : !i.skippedBefore;
}
