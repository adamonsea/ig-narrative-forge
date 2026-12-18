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

import { READER_FAILED, READER_PAUSED, isReaderFault, readerFaultMessage } from "@/lib/eventSourceFailures";
import { brokenKind, judgeEventSource } from "../../supabase/functions/_shared/sourceHealthRules";

describe("our own reader failing is never blamed on the site", () => {
  const now = Date.parse("2026-12-18T07:00:00Z");
  it("a refused reading service is paused, anything else failed", () => {
    expect(readerFaultMessage(403, "credit_hard_block_workspace")).toBe(READER_PAUSED);
    expect(readerFaultMessage(402, "")).toBe(READER_PAUSED);
    expect(readerFaultMessage(null, "workspace spending limit reached")).toBe(READER_PAUSED);
    expect(readerFaultMessage(500, "upstream error")).toBe(READER_FAILED);
    expect(readerFaultMessage(null, "no output")).toBe(READER_FAILED);
  });
  it("adds no failure and no back-off, so the owner is never asked to review", () => {
    expect(failureStateAfterCheck(0, READER_PAUSED, now)).toEqual({ consecutive_failures: 0, next_check_after: null });
    expect(failureStateAfterCheck(2, READER_FAILED, now)).toEqual({ consecutive_failures: 2, next_check_after: null });
    expect(isBlockedRead(READER_PAUSED)).toBe(false);
  });
  it("reports as ours to check from the first time, including rows with the old wording", () => {
    const old = "This page could not be checked. Try again.";
    expect(isReaderFault(old)).toBe(true);
    for (const error of [READER_PAUSED, READER_FAILED, old]) {
      expect(brokenKind(error)).toBe("curatr");
      const v = judgeEventSource({ now, createdAt: null, arrivals: [], error, errorAt: now - 3_600_000 }, 12, 0);
      expect([v.state, v.broken_kind]).toEqual(["broken", "curatr"]);
    }
  });
  it("real site trouble still needs three failed checks and stays a site problem", () => {
    const site = { now, createdAt: null, arrivals: [], error: "The page didn’t respond.", errorAt: now - 3_600_000 };
    expect(judgeEventSource(site, 12, 1).state).toBe("healthy");
    expect([judgeEventSource(site, 12, 3).state, judgeEventSource(site, 12, 3).broken_kind]).toEqual(["broken", "site"]);
  });
});
