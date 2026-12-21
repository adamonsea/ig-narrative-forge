import { describe, expect, it } from "vitest";
import { AUTOPILOT_MAX_AGE_HOURS, itemAgeHours, staleForAutopilot } from "@/lib/autopilotAge";

const now = Date.parse("2026-12-21T12:00:00Z");
const ago = (h: number) => new Date(now - h * 3_600_000).toISOString();

describe("Autopilot leaves old news for the owner", () => {
  it("uses one setting of 72 hours", () => {
    expect(AUTOPILOT_MAX_AGE_HOURS).toBe(72);
  });
  it("writes an item 71 hours old and not one 73 hours old", () => {
    expect(staleForAutopilot({ sourceDate: ago(71), arrival: ago(1), at: now })).toBe(false);
    expect(staleForAutopilot({ sourceDate: ago(73), arrival: ago(1), at: now })).toBe(true);
  });
  it("falls back to arrival when the source gave no date, or a date that can't be read", () => {
    expect(staleForAutopilot({ sourceDate: null, arrival: ago(73), at: now })).toBe(true);
    expect(staleForAutopilot({ sourceDate: "not a date", arrival: ago(71), at: now })).toBe(false);
    expect(staleForAutopilot({ at: now })).toBe(false);
    expect(itemAgeHours(null, ago(5), now)).toBeCloseTo(5);
  });
  it("never stops what the owner does by hand", () => {
    expect(staleForAutopilot({ sourceDate: ago(500), arrival: ago(480), at: now, byHand: true })).toBe(false);
  });
  it("judges publishing at the time the story was written, so a fresh story still goes out on a later slot", () => {
    const written = now - 30 * 3_600_000;
    expect(staleForAutopilot({ sourceDate: ago(90), arrival: ago(89), at: written })).toBe(false);
    expect(staleForAutopilot({ sourceDate: ago(480), arrival: ago(470), at: written })).toBe(true);
  });
});
