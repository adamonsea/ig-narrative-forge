import { describe, expect, it } from "vitest";
import { blockedWaitHours, eventSourceNeedsReview, failureStateAfterCheck, isBlockedRead } from "@/lib/eventSourceFailures";

const now = Date.parse("2026-12-15T06:15:00Z");
const hoursAhead = (iso: string | null) => (Date.parse(iso!) - now) / 3_600_000;

describe("failed event-source checks", () => {
  it("needs review after 3 failed checks in a row, or 2 with nothing coming up", () => {
    expect(eventSourceNeedsReview(1, 4, true)).toBe(false);
    expect(eventSourceNeedsReview(2, 4, true)).toBe(false);
    expect(eventSourceNeedsReview(3, 4, true)).toBe(true);
    expect(eventSourceNeedsReview(1, 0, true)).toBe(false);
    expect(eventSourceNeedsReview(2, 0, true)).toBe(true);
    expect(eventSourceNeedsReview(5, 0, false)).toBe(false);
  });

  it("a blocked visit waits about a day, then two, capped at four", () => {
    expect(isBlockedRead("The page returned an error (403).")).toBe(true);
    expect(isBlockedRead("The page returned an error (429).")).toBe(true);
    expect(isBlockedRead("The page returned an error (404).")).toBe(false);
    expect([1, 2, 3, 6].map(blockedWaitHours)).toEqual([23, 47, 95, 95]);
    const first = failureStateAfterCheck(0, "The page returned an error (403).", now);
    expect(first.consecutive_failures).toBe(1);
    expect(hoursAhead(first.next_check_after)).toBe(23);
    expect(hoursAhead(failureStateAfterCheck(1, "The page returned an error (403).", now).next_check_after)).toBe(47);
  });

  it("other failures keep the normal rhythm, and a clean read resets everything", () => {
    expect(failureStateAfterCheck(1, "The page returned an error (500).", now)).toEqual({ consecutive_failures: 2, next_check_after: null });
    expect(failureStateAfterCheck(2, null, now)).toEqual({ consecutive_failures: 0, next_check_after: null });
  });
});
