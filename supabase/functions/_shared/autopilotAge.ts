/**
 * How old a news item may be before Autopilot leaves it for the owner. One setting, pure rules, no I/O.
 * Autopilot never writes, and the publisher never sends out on its own, a news item whose source date
 * (or arrival, when the source gave no date) is older than this. Anything the owner does by hand is
 * never stopped. Events are not news items and never pass through here.
 * Re-exported in src/lib/autopilotAge.ts; checked by src/test/autopilotAge.test.ts.
 */
export const AUTOPILOT_MAX_AGE_HOURS = 72;

const HOUR = 3_600_000;
const ms = (v: string | null | undefined) => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };

/** Hours between the item's date (source date first, else arrival) and `at`; null when it has neither. */
export function itemAgeHours(sourceDate: string | null | undefined, arrival: string | null | undefined, at: number): number | null {
  const from = ms(sourceDate) ?? ms(arrival);
  return from === null ? null : (at - from) / HOUR;
}

export interface AutopilotAgeInput {
  sourceDate?: string | null | undefined;
  arrival?: string | null | undefined;
  /** The moment being judged: now for writing, the time the story was written for publishing. */
  at: number;
  /** The owner chose this item (approved, wrote or published it by hand): the rule never applies. */
  byHand?: boolean | undefined;
}

/** True when Autopilot must leave this item alone. An item with no date at all is never stopped. */
export function staleForAutopilot(i: AutopilotAgeInput, maxHours = AUTOPILOT_MAX_AGE_HOURS): boolean {
  if (i.byHand) return false;
  const age = itemAgeHours(i.sourceDate, i.arrival, i.at);
  return age !== null && age > maxHours;
}
