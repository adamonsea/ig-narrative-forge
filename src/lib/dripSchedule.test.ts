// run with: bun test ./src/lib/dripSchedule.test.ts
import { describe, expect, it } from "bun:test";
import { normaliseDripSettings, pickDueReleases, planDripReleases, type DripStory } from "../../supabase/functions/_shared/dripSchedule.ts";

const EASTBOURNE = normaliseDripSettings({ intervalHours: 3, perRelease: 2, startHour: 6, endHour: 22 });
const NOW = Date.parse("2026-11-30T14:45:00Z");
const fresh = (n: number): DripStory[] =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, scheduledAt: null, createdAt: `2026-11-30T12:${String(30 + i).padStart(2, "0")}:00Z` }));
const times = (m: Map<string, string>) => [...m.values()];

describe("drip release plan", () => {
  it("2 every 3h from 06:00 to 22:00: 9 stories spread 2,2,2 today then 2,1 tomorrow", () => {
    expect(times(planDripReleases(fresh(9), NOW, EASTBOURNE))).toEqual([
      "2026-11-30T15:00:00.000Z", "2026-11-30T15:00:00.000Z",
      "2026-11-30T18:00:00.000Z", "2026-11-30T18:00:00.000Z",
      "2026-11-30T21:00:00.000Z", "2026-11-30T21:00:00.000Z",
      "2026-12-01T06:00:00.000Z", "2026-12-01T06:00:00.000Z",
      "2026-12-01T09:00:00.000Z",
    ]);
  });

  it("counts stories already booked even when stored in database text format", () => {
    const booked: DripStory[] = [
      { id: "a", scheduledAt: "2026-11-30 15:00:00+00", createdAt: "2026-11-30T10:00:00Z" },
      { id: "b", scheduledAt: "2026-11-30T15:00:00+00:00", createdAt: "2026-11-30T10:01:00Z" },
    ];
    const plan = planDripReleases([...booked, ...fresh(1)], NOW, EASTBOURNE);
    expect([...plan.entries()]).toEqual([["s0", "2026-11-30T18:00:00.000Z"]]);
  });

  it("never puts more than the per-release number in one slot, and repairs an overfilled slot", () => {
    const overfilled = fresh(5).map((s) => ({ ...s, scheduledAt: "2026-11-30T15:00:00Z" }));
    const plan = planDripReleases(overfilled, NOW, EASTBOURNE);
    expect([...plan.entries()]).toEqual([
      ["s2", "2026-11-30T18:00:00.000Z"], ["s3", "2026-11-30T18:00:00.000Z"], ["s4", "2026-11-30T21:00:00.000Z"],
    ]);
  });

  it("is stable: running again changes nothing", () => {
    const first = planDripReleases(fresh(7), NOW, EASTBOURNE);
    const slotted = fresh(7).map((s) => ({ ...s, scheduledAt: first.get(s.id) ?? null }));
    expect(planDripReleases(slotted, NOW, EASTBOURNE).size).toBe(0);
  });

  it("leaves stories that are already due for the publisher", () => {
    const due: DripStory = { id: "due", scheduledAt: "2026-11-30T12:00:00Z", createdAt: "2026-11-30T09:00:00Z" };
    expect(planDripReleases([due], NOW, EASTBOURNE).has("due")).toBe(false);
  });

  it("outside active hours, the first release is the next day's start", () => {
    const late = Date.parse("2026-11-30T22:30:00Z");
    expect(times(planDripReleases(fresh(1), late, EASTBOURNE))).toEqual(["2026-12-01T06:00:00.000Z"]);
  });

  it("slots count from the start hour, not midnight", () => {
    const s = normaliseDripSettings({ intervalHours: 4, perRelease: 1, startHour: 7, endHour: 20 });
    expect(times(planDripReleases(fresh(4), Date.parse("2026-11-30T06:00:00Z"), s))).toEqual([
      "2026-11-30T07:00:00.000Z", "2026-11-30T11:00:00.000Z", "2026-11-30T15:00:00.000Z", "2026-11-30T19:00:00.000Z",
    ]);
  });

  it("a story landing exactly on a slot time waits for the next slot", () => {
    expect(times(planDripReleases(fresh(1), Date.parse("2026-11-30T15:00:00Z"), EASTBOURNE))).toEqual(["2026-11-30T18:00:00.000Z"]);
  });
});

describe("due releases", () => {
  it("publishes at most one release's worth per run, oldest first", () => {
    const due = ["2026-11-30T12:00:00Z", "2026-11-30T09:00:00Z", "2026-11-30T09:00:00Z", "2026-11-30T15:00:00Z"]
      .map((t, i) => ({ id: `d${i}`, scheduledAt: t }));
    expect(pickDueReleases(due, 2).map((d) => d.id)).toEqual(["d1", "d2"]);
  });
});
