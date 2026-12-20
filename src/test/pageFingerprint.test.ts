import { describe, expect, it } from "vitest";
import { canSkipRead, pageFingerprint } from "../../supabase/functions/scrape-whats-on/pageFingerprint";

describe("skip unchanged what's-on pages", () => {
  const at = (iso: string) => new Date(iso);
  it("skips an unchanged page already read earlier the same London day", async () => {
    const fp = await pageFingerprint("Quiz night\nThu 4 Dec");
    expect(canSkipRead({ fingerprint: fp, readAt: "2026-12-18T06:15:00Z" }, fp, at("2026-12-18T17:15:00Z"))).toBe(true);
  });
  it("reads again when the text has changed", async () => {
    const before = await pageFingerprint("Quiz night\nThu 4 Dec");
    const after = await pageFingerprint("Quiz night\nFri 5 Dec");
    expect(after).not.toBe(before);
    expect(canSkipRead({ fingerprint: before, readAt: "2026-12-18T06:15:00Z" }, after, at("2026-12-18T17:15:00Z"))).toBe(false);
  });
  it("always reads on the first check of a new London day, so a full read is never more than 24 hours old", () => {
    expect(canSkipRead({ fingerprint: "a", readAt: "2026-12-17T17:15:00Z" }, "a", at("2026-12-18T06:15:00Z"))).toBe(false);
    // 23:30 UTC in June is already the next day in London
    expect(canSkipRead({ fingerprint: "a", readAt: "2026-06-10T22:30:00Z" }, "a", at("2026-06-10T23:30:00Z"))).toBe(false);
  });
  it("reads when there is no earlier read to compare with", () => {
    expect(canSkipRead(null, "a")).toBe(false);
    expect(canSkipRead({ fingerprint: null, readAt: null }, "a")).toBe(false);
    expect(canSkipRead({ fingerprint: "a", readAt: "not a date" }, "a")).toBe(false);
  });
  describe("once-a-day sources (the costly reader)", () => {
    const day = { fingerprint: "a", readAt: "2026-12-20T06:15:00Z", oncePerDay: true };
    it("skips later scheduled checks that day even when the page has changed", () => {
      expect(canSkipRead(day, "b", at("2026-12-20T17:15:00Z"))).toBe(true);
    });
    it("reads in full on the first check of the next London day, so dates roll on", () => {
      expect(canSkipRead(day, "a", at("2026-12-21T06:15:00Z"))).toBe(false);
      expect(canSkipRead(day, "b", at("2026-12-21T06:15:00Z"))).toBe(false);
    });
    it("reads when today's full read never completed", () => {
      expect(canSkipRead({ fingerprint: "a", readAt: null, oncePerDay: true }, "b", at("2026-12-20T17:15:00Z"))).toBe(false);
    });
    it("leaves cheaper-reader sources on the changed-page rule", () => {
      expect(canSkipRead({ fingerprint: "a", readAt: "2026-12-20T06:15:00Z" }, "b", at("2026-12-20T17:15:00Z"))).toBe(false);
    });
  });
});
