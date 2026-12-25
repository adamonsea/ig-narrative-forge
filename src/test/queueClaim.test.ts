import { describe, expect, it } from "vitest";
import { claimJob, failJob, finishJob, takeJob, type ClaimableJob } from "@/lib/queueClaim";

type Row = Record<string, unknown>;

/** A tiny stand-in for the queue table: a filter and its change apply in one step, as they do in the database. */
function fakeDb(rows: Row[]) {
  const builder = (op: "update" | "delete", patch: Row) => {
    let filter: Row = {};
    const run = async () => {
      await Promise.resolve();
      const hit = rows.filter((r) => Object.entries(filter).every(([k, v]) => r[k] === v));
      for (const r of hit) {
        if (op === "update") Object.assign(r, patch);
        else rows.splice(rows.indexOf(r), 1);
      }
      return { data: hit.map((r) => ({ id: r["id"] })), error: null };
    };
    const b = {
      match(f: Row) { filter = { ...filter, ...f }; return b; },
      select() { return run(); },
    };
    return b;
  };
  return { from: () => ({ update: (patch: Row) => builder("update", patch), delete: () => builder("delete", {}) }) };
}

const pending = (id: string, extra: Row = {}): Row => ({ id, status: "pending", attempts: 0, max_attempts: 3, started_at: null, ...extra });
const read = (r: Row): ClaimableJob => ({ id: String(r["id"]), attempts: Number(r["attempts"]), max_attempts: Number(r["max_attempts"]) });
const notPaused = async () => false;
const tick = () => new Promise((r) => setTimeout(r, 1));

describe("writing queue: one run per job", () => {
  it("two overlapping runs over the same 5 jobs write each story once, and all 5 are written", async () => {
    const rows = ["a", "b", "c", "d", "e"].map((id) => pending(id));
    const db = fakeDb(rows);
    const writes = new Map<string, number>();
    const run = async () => {
      const seen = rows.map(read); // both runs read the same pending list before either starts
      return async () => {
        for (const job of seen) {
          const taken = await takeJob(db, job, notPaused);
          if (taken === "paused" || taken === "taken") continue;
          writes.set(job.id, (writes.get(job.id) ?? 0) + 1);
          await tick();
          expect(await finishJob(db, taken, { status: "completed" })).toBe(true);
        }
      };
    };
    const [first, second] = [await run(), await run()];
    await Promise.all([first(), second()]);
    expect([...writes.entries()].sort()).toEqual([["a", 1], ["b", 1], ["c", 1], ["d", 1], ["e", 1]]);
    expect(rows.every((r) => r["status"] === "completed" && r["attempts"] === 1)).toBe(true);
  });

  it("a second claim of a job read as pending is refused quietly, with no extra attempt", async () => {
    const rows = [pending("a")];
    const db = fakeDb(rows);
    const seen = read(rows[0]!);
    expect(await claimJob(db, seen)).not.toBeNull();
    expect(await claimJob(db, seen)).toBeNull();
    expect(rows[0]!["attempts"]).toBe(1);
    expect(rows[0]!["status"]).toBe("processing");
  });

  it("a stale run can't finish or fail a job after it was reset and claimed by another", async () => {
    const rows = [pending("a")];
    const db = fakeDb(rows);
    const slow = await claimJob(db, read(rows[0]!), new Date("2026-12-25T10:00:00Z"));
    Object.assign(rows[0]!, { status: "pending", started_at: null }); // the 10-minute reset
    const fresh = await claimJob(db, read(rows[0]!), new Date("2026-12-25T10:11:00Z"));
    expect(slow && fresh).toBeTruthy();
    expect(await finishJob(db, slow!, { status: "completed", result_data: "old" })).toBe(false);
    expect(await failJob(db, slow!, { id: "a", attempts: 0, max_attempts: 3 }, "late error")).toBe("lost");
    expect(rows[0]!["status"]).toBe("processing");
    expect(rows[0]!["started_at"]).toBe("2026-12-25T10:11:00.000Z");
    expect(await finishJob(db, fresh!, { status: "completed" })).toBe(true);
    expect(rows[0]!["status"]).toBe("completed");
  });

  it("a paused feed's job stays pending and untouched", async () => {
    const rows = [pending("a")];
    const before = { ...rows[0]! };
    expect(await takeJob(fakeDb(rows), read(rows[0]!), async () => true)).toBe("paused");
    expect(rows[0]).toEqual(before);
  });

  it("a failed write retries up to the limit, then is no longer picked", async () => {
    const rows = [pending("a")];
    const db = fakeDb(rows);
    let writes = 0;
    while (rows[0]!["status"] === "pending" && Number(rows[0]!["attempts"]) < 3) { // the queue's own selection rule
      const job = read(rows[0]!);
      const claim = await claimJob(db, job);
      writes++;
      expect(await failJob(db, claim!, job, "model down")).toBe("retry");
    }
    expect(writes).toBe(3);
    expect(rows[0]!["attempts"]).toBe(3);
    expect(rows[0]!["error_message"]).toBe("model down");
  });

  it("a job already at its limit is removed when it fails again", async () => {
    const rows = [pending("a", { attempts: 1, max_attempts: 1 })];
    const db = fakeDb(rows);
    const job = read(rows[0]!);
    const claim = await claimJob(db, job);
    expect(await failJob(db, claim!, job, "model down")).toBe("returned");
    expect(rows).toHaveLength(0);
  });
});
