import { describe, expect, it } from "vitest";
import { feedStatuses, gatherSummary, needALookCount, needALookLine, sourceStatus, statusKey, type SourceRead } from "@/lib/sourceStatus";
import type { SourceValue } from "@/lib/sourceValue";

const now = Date.parse("2026-12-21T14:00:00Z");
const src = (o: Partial<SourceValue> = {}): SourceValue => ({ kind: "news", source_id: "a", kept: 0, credits: 0, quiet_reads: 0, last_new_at: null, listing: false, is_active: true, ...o });
const read = (o: Partial<SourceRead> = {}): SourceRead => ({ at: "2026-12-21T13:55:00Z", found: 0, new: 0, stored: 0, off: 0, error: null, ...o });
const failed = read({ error: "zero_extraction" });
const offTopic = read({ found: 9, new: 5, off: 5, items: [{ title: "A report", url: "https://x.test/a" }] });

describe("the one source status", () => {
  it("shows nothing for a source that is fine", () => {
    expect(sourceStatus(src({ kept: 12, credits: 3, reads: [read({ found: 10, new: 3, stored: 3 })] }), 0.25, now)).toBeNull();
    expect(sourceStatus(src(), null, now)).toBeNull();
  });

  it("is Checking only while the first check is fresh", () => {
    expect(sourceStatus(src({ first_check: { state: "checking", at: "2026-12-21T13:59:00Z" } }), null, now)?.key).toBe("checking");
    expect(sourceStatus(src({ first_check: { state: "checking", at: "2026-12-21T13:00:00Z" } }), null, now)).toBeNull();
  });

  it("is Can't read after three failed reads in a row, never after one blip", () => {
    const ok = read({ found: 8 });
    expect(sourceStatus(src({ reads: [failed, failed, failed, ok] }), null, now)?.sentence).toBe("We couldn't find articles on this page.");
    expect(sourceStatus(src({ reads: [failed, ok, ok] }), null, now)).toBeNull();
    expect(sourceStatus(src({ reads: [read({ error: "all_methods_failed" })] }), null, now)?.sentence).toBe("This site blocks automatic reading.");
    expect(sourceStatus(src({ reads: [read({ error: "no_response" })] }), null, now)?.label).toBe("Can't read");
    expect(sourceStatus(src({ needs_review: true, kind: "events" }), null, now)?.sentence).toBe("We couldn't find events on this page.");
    expect(sourceStatus(src({ first_check: { state: "done", at: "2026-12-20T10:00:00Z", outcome: "unreadable", firecrawlUsed: true } }), null, now)?.key).toBe("cant_read");
  });

  it("is Off-topic when every read that found something was filtered out", () => {
    const s = sourceStatus(src({ reads: [offTopic, read(), offTopic] }), null, now);
    expect(s?.label).toBe("Off-topic");
    expect(s?.sentence).toBe("Finds articles, but none match your feed's topics.");
    expect(s?.items).toEqual([{ title: "A report", url: "https://x.test/a" }]);
    expect(sourceStatus(src({ reads: [offTopic, read({ found: 9, new: 5, off: 2, stored: 3 })] }), null, now)).toBeNull();
  });

  it("is Low value by the existing rule, with the credits in the sentence", () => {
    expect(sourceStatus(src({ credits: 15 }), null, now)?.sentence).toBe("Used 15 credits, kept nothing in 30 days.");
    expect(sourceStatus(src({ credits: 4, kept: 2 }), 0.2, now)?.sentence).toBe("Used 4 credits for 2 kept in 30 days.");
    expect(sourceStatus(src({ credits: 0, kept: 0 }), 0.2, now)).toBeNull();
  });

  it("is Quiet only in back-off", () => {
    expect(sourceStatus(src({ quiet_reads: 12, last_new_at: "2026-12-02T09:00:00Z" }), null, now)?.sentence).toBe("Nothing new since 2 Dec. Checked weekly.");
    expect(sourceStatus(src({ quiet_reads: 2, last_new_at: "2026-12-02T09:00:00Z" }), null, now)).toBeNull();
  });

  it("shows only the most pressing: Checking, Can't read, Off-topic, Low value, Quiet", () => {
    const all = src({ credits: 15, quiet_reads: 12, last_new_at: "2026-11-01T09:00:00Z", reads: [failed, failed, failed, offTopic] });
    expect(sourceStatus({ ...all, first_check: { state: "checking", at: "2026-12-21T13:59:30Z" } }, null, now)?.key).toBe("checking");
    expect(sourceStatus(all, null, now)?.key).toBe("cant_read");
    expect(sourceStatus({ ...all, reads: [offTopic] }, null, now)?.key).toBe("off_topic");
    expect(sourceStatus({ ...all, reads: [] }, null, now)?.key).toBe("low_value");
    expect(sourceStatus({ ...all, reads: [], credits: 0 }, null, now)?.key).toBe("quiet");
  });

  it("counts for the Desk only switched-on sources that need a look", () => {
    const rows = [src({ source_id: "a", credits: 15 }), src({ source_id: "b", reads: [failed] }), src({ source_id: "c", quiet_reads: 12 }),
      src({ source_id: "d", credits: 9, is_active: false }), src({ source_id: "e", kept: 5 })];
    expect(needALookCount(rows, now)).toBe(2);
    expect(feedStatuses(rows, now).has(statusKey("news", "d"))).toBe(false);
    expect(needALookLine(2)).toBe("2 sources need a look");
    expect(needALookLine(1)).toBe("1 source needs a look");
  });
});

describe("gather summary", () => {
  const since = "2026-12-21T13:50:00Z";
  it("adds up what the Gather's own reads did", () => {
    const rows = [src({ source_id: "a", reads: [read({ found: 10, new: 5, stored: 3, off: 2 })] }), src({ source_id: "b", reads: [offTopic] }),
      src({ source_id: "c", reads: [failed] }), src({ source_id: "d", reads: [failed] }), src({ source_id: "e", reads: [read({ at: "2026-12-20T09:00:00Z", stored: 9 })] })];
    const s = gatherSummary(rows, since)!;
    expect(s.lead).toBeNull();
    expect(s.parts.map((p) => p.text).join(" · ")).toBe("3 new · 7 off-topic · 2 can't read");
    expect(s.parts[2]?.ids).toEqual(["c", "d"]);
  });
  it("says why when nothing is new, and nothing when no source was read", () => {
    const s = gatherSummary([src({ reads: [failed] }), src({ source_id: "b", reads: [failed] })], since)!;
    expect([s.lead, ...s.parts.map((p) => p.text)].join(" · ")).toBe("Nothing new · 2 can't read");
    expect(gatherSummary([src({ reads: [read({ at: "2026-12-20T09:00:00Z" })] })], since)).toBeNull();
  });
});
