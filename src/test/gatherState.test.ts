import { describe, expect, it } from "vitest";
import { gatherView, type GatherStatus } from "@/lib/gatherState";

const T = Date.parse("2026-12-13T12:00:00Z");
const base: GatherStatus = { status: null, requested_at: null, finished_at: null, stories_found: null, cooldown_until: null, last_gathered_at: null, next_auto_at: null, now: "" };
const iso = (minFromT: number) => new Date(T + minFromT * 60000).toISOString();

describe("manual Gather rules", () => {
  it("is ready when never gathered by hand", () => expect(gatherView(base, T).canGather).toBe(true));
  it("waits 20 minutes after a manual run, counting down", () => {
    const s = { ...base, status: "done" as const, requested_at: iso(-6), cooldown_until: iso(14), stories_found: 3 };
    const v = gatherView(s, T);
    expect(v.phase).toBe("cooldown");
    expect(v.canGather).toBe(false);
    expect(v.cooldownLine).toBe("Next manual gather in 14 min");
  });
  it("is ready again once 20 minutes have passed", () => {
    const s = { ...base, status: "done" as const, cooldown_until: iso(0) };
    expect(gatherView(s, T).canGather).toBe(true);
  });
  it("cannot be pressed while waiting or gathering", () => {
    expect(gatherView({ ...base, status: "queued", cooldown_until: iso(20) }, T).phase).toBe("gathering");
    expect(gatherView({ ...base, status: "running", cooldown_until: iso(19) }, T).canGather).toBe(false);
  });
  it("always shows last gathered and next automatic gather", () => {
    const v = gatherView({ ...base, last_gathered_at: iso(-12), next_auto_at: iso(160) }, T);
    expect(v.lastLine).toBe("Gathered 12 min ago");
    expect(v.nextLine).toBe("Next automatic gather 14:40");
  });
  it("reports the real number of stories found", () => {
    expect(gatherView({ ...base, status: "done", stories_found: 0 }, T).result?.message).toBe("No new stories.");
    expect(gatherView({ ...base, status: "done", stories_found: 1 }, T).result?.message).toBe("1 new story in the Story pool.");
  });
  it('reports event-source discoveries as events, not new stories', () => {
    expect(gatherView({ ...base, status: 'done', source_kind: 'events', stories_found: 5 }, T).result?.message).toBe('5 events found. Check the Desk.');
  });
});
