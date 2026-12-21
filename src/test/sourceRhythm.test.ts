import { describe, expect, it } from "vitest";
import { QUIET_BACKOFF as S, dueForScheduledRead, quietGapDays, rhythmAfterRead, rhythmLine } from "@/lib/sourceRhythm";

const DAY = 86_400_000;
const now = Date.parse("2026-12-21T12:00:00Z");
const old = new Date(now - 40 * DAY).toISOString(); // 11 Nov

describe("quiet source back-off", () => {
  it("keeps the normal schedule until N quiet reads in a row", () => {
    expect(quietGapDays(S.after - 1, old, now)).toBe(0);
    expect(quietGapDays(S.after, old, now)).toBe(1);
  });
  it("grows daily, every 3 days, weekly, then stops at the monthly floor", () => {
    const at = (step: number) => quietGapDays(S.after + step * S.readsPerStep, old, now);
    expect([at(0), at(1), at(2), at(3), at(4), at(50)]).toEqual([1, 3, 7, 30, 30, 30]);
  });
  it("never reads a producing source less, whatever its quiet count", () => {
    const recent = new Date(now - (S.producingDays - 1) * DAY).toISOString();
    expect(quietGapDays(500, recent, now)).toBe(0);
    expect(rhythmAfterRead({ quiet_reads: 500, last_new_at: recent }, "quiet", true, now).next_check_after).toBeNull();
  });
  it("resets to the normal schedule on any new item", () => {
    const next = rhythmAfterRead({ quiet_reads: 40, last_new_at: old, next_check_after: new Date(now + 20 * DAY).toISOString() }, "new", true, now);
    expect(next).toEqual({ quiet_reads: 0, last_new_at: new Date(now).toISOString(), next_check_after: null });
    expect(quietGapDays(next.quiet_reads, next.last_new_at, now)).toBe(0);
  });
  it("counts only our own timed reads, and a quiet read sets the next one", () => {
    let st = { quiet_reads: 0, last_new_at: old as string | null, next_check_after: null as string | null };
    for (let i = 0; i < S.after - 1; i++) st = rhythmAfterRead(st, "quiet", true, now);
    expect(st.next_check_after).toBeNull();
    st = rhythmAfterRead(st, "quiet", true, now);
    expect(st.quiet_reads).toBe(S.after);
    expect(Date.parse(st.next_check_after!)).toBe(now + DAY - 3_600_000);
    // An owner's Gather that finds nothing changes neither the count nor the wait
    expect(rhythmAfterRead(st, "quiet", false, now)).toEqual(st);
  });
  it("a failed read is not a quiet read", () => {
    const st = { quiet_reads: 3, last_new_at: old, next_check_after: null };
    expect(rhythmAfterRead(st, "failed", true, now)).toEqual(st);
  });
  it("scheduled reads wait; a missing or past time is due", () => {
    expect(dueForScheduledRead(new Date(now + 1000).toISOString(), now)).toBe(false);
    expect(dueForScheduledRead(new Date(now - 1000).toISOString(), now)).toBe(true);
    expect(dueForScheduledRead(null, now)).toBe(true);
  });
  it("an events source with events still coming up is read at least daily", () => {
    expect(quietGapDays(S.after + 3 * S.readsPerStep, old, now, { listing: true })).toBe(S.listingMaxDays);
  });
  it("catches every new item of a slow source within its current gap (40 days, one post a fortnight)", () => {
    // Timed reads three times a day; the source posts on days 16 and 31.
    let st = { quiet_reads: 0, last_new_at: null as string | null, next_check_after: null as string | null };
    const posts = [16 * DAY, 31 * DAY];
    const caught: number[] = [];
    for (let t = 0; t < 40 * DAY; t += DAY / 3) {
      if (!dueForScheduledRead(st.next_check_after, t)) continue;
      const fresh = posts.filter((p) => p <= t && !caught.includes(p));
      caught.push(...fresh);
      st = rhythmAfterRead(st, fresh.length ? "new" : "quiet", true, t);
    }
    expect(caught).toEqual(posts);
  });
  it("words the tooltip line", () => {
    expect(rhythmLine(S.after + 2 * S.readsPerStep, "2026-12-02T09:00:00Z", Date.parse("2027-01-20T12:00:00Z"))).toBe("Checked weekly: nothing new since 2 Dec");
    expect(rhythmLine(S.after, null, now)).toBe("Checked daily: nothing new yet");
    expect(rhythmLine(2, old, now)).toBeNull();
  });
});
