import { describe, expect, it } from "vitest";
import { creditsLabel, isLowValue, medianCostPerKept, valueLine } from "@/lib/sourceValue";
import { byCredits, type AdminFeedSources, type AdminSource } from "@/components/admin/FeedSourcesPanel";

describe("source value", () => {
  it("writes the quiet line, with DeepSeek shown as 0 credits and a note", () => {
    expect(valueLine({ kept: 12, credits: 3.4 })).toBe("12 kept · 3.4 credits · 30 days");
    expect(valueLine({ kept: 4, credits: 0, deepseek_calls: 9 })).toBe("4 kept · 0 credits (DeepSeek) · 30 days");
    expect(valueLine({ kept: 4, credits: 0.6, deepseek_calls: 9 })).toBe("4 kept · 0.6 credits · 30 days");
    expect(creditsLabel(1)).toBe("1 credit");
    expect(creditsLabel(0.02)).toBe("under 0.1 credits");
  });

  it("takes the feed's median from sources that used credits and kept something", () => {
    expect(medianCostPerKept([{ kept: 10, credits: 1 }, { kept: 10, credits: 2 }, { kept: 1, credits: 3 }, { kept: 50, credits: 0 }, { kept: 0, credits: 4 }])).toBeCloseTo(0.2);
    expect(medianCostPerKept([{ kept: 10, credits: 1 }, { kept: 10, credits: 3 }])).toBeCloseTo(0.2);
    expect(medianCostPerKept([{ kept: 50, credits: 0 }])).toBeNull();
  });

  it("marks a source low value when it used credits and kept nothing", () => {
    expect(isLowValue({ kept: 0, credits: 0.3 }, null)).toBe(true);
    expect(isLowValue({ kept: 0, credits: 0 }, null)).toBe(false);
    expect(isLowValue({ kept: 0, credits: 0, deepseek_calls: 40 }, 0.2)).toBe(false);
  });

  it("marks a source low value only above 5 times the feed's median cost per kept item", () => {
    expect(isLowValue({ kept: 2, credits: 2.2 }, 0.2)).toBe(true);
    expect(isLowValue({ kept: 2, credits: 2 }, 0.2)).toBe(false);
    expect(isLowValue({ kept: 2, credits: 2.2 }, null)).toBe(false);
    expect(isLowValue({ kept: 30, credits: 0 }, 0.2)).toBe(false);
  });

  it("sorts super admin feeds and their sources by credits, dearest first", () => {
    const s = (id: string, credits: number) => ({ id, credits_30d: credits, kept_30d: 1 }) as AdminSource;
    const f = (name: string, sources: AdminSource[]) => ({ topic_id: name, name, slug: name, owner: "", sources }) as AdminFeedSources;
    const out = byCredits([f("a", [s("a1", 0.5), s("a2", 1)]), f("b", [s("b1", 4), s("b2", 9)])]);
    expect(out.map((x) => x.name)).toEqual(["b", "a"]);
    expect(out[0]?.sources.map((x) => x.id)).toEqual(["b2", "b1"]);
  });
});
