import { describe, expect, it } from "vitest";
import { capacityWarnings, isBlockedReason, type CapacityMetrics } from "../../supabase/functions/_shared/capacityWarnings";

const calm: CapacityMetrics = { firecrawlUsedToday: 10, activeSources: 77, blockedSources: 0, overdueFeedMinutes: [5], oldestWaitingJobMinutes: { writing: 2 } };
const keys = (m: Partial<CapacityMetrics>) => capacityWarnings({ ...calm, ...m }).map((w) => w.key);

describe("capacity warnings fire before limits", () => {
  it("is quiet when everything has headroom", () => expect(keys({})).toEqual([]));
  it("Firecrawl warns at 60 of 100, urgent at 85, before the cap", () => {
    expect(keys({ firecrawlUsedToday: 59 })).toEqual([]);
    expect(keys({ firecrawlUsedToday: 60 })).toEqual(["firecrawl:warn"]);
    expect(keys({ firecrawlUsedToday: 85 })).toEqual(["firecrawl:urgent"]);
  });
  it("blocked sources warn at 10% with at least three sources", () => {
    expect(keys({ activeSources: 20, blockedSources: 2 })).toEqual([]);
    expect(keys({ activeSources: 30, blockedSources: 3 })).toEqual(["blocked:warn"]);
    expect(keys({ activeSources: 10, blockedSources: 3 })).toEqual(["blocked:urgent"]);
  });
  it("starvation warns once a feed is past one missed sweep", () => {
    expect(keys({ overdueFeedMinutes: [179] })).toEqual([]);
    expect(keys({ overdueFeedMinutes: [180, 10] })).toEqual(["starved:warn"]);
    expect(keys({ overdueFeedMinutes: [360] })).toEqual(["starved:urgent"]);
  });
  it("backlog warns at 30 minutes, urgent at 90", () => {
    expect(keys({ oldestWaitingJobMinutes: { writing: 29, gather: null } })).toEqual([]);
    expect(keys({ oldestWaitingJobMinutes: { writing: 30 } })).toEqual(["backlog:writing:warn"]);
    expect(keys({ oldestWaitingJobMinutes: { writing: 95 } })).toEqual(["backlog:writing:urgent"]);
  });
  it("warns when our own reader fails on three or more events sources", () => {
    expect(keys({ readerFaultSources: 2 })).toEqual([]);
    expect(keys({ readerFaultSources: 30 })).toEqual(["reader:urgent"]);
  });
  it("recognises block replies only", () => {
    expect(isBlockedReason("HTTP 403 Forbidden")).toBe(true);
    expect(isBlockedReason("429 Too Many Requests")).toBe(true);
    expect(isBlockedReason("timeout after 20s")).toBe(false);
  });
});
