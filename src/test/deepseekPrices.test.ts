import { describe, expect, it } from "vitest";
import { DEEPSEEK_PRICES, deepseekCostUsd, deepseekPeak } from "@/lib/deepseekPrices";
import { callCostUsd } from "../../supabase/functions/_shared/aiSpend.ts";

const offPeak = new Date("2026-12-25T12:00:00Z"); // Friday afternoon UTC
const peak = new Date("2026-12-25T07:00:00Z"); // Friday, inside 06:00-10:00 UTC
const saturday = new Date("2026-12-26T07:00:00Z");
const split = { cacheHit: 1000, cacheMiss: 2000, output: 500 };

describe("DeepSeek cost", () => {
  it("names where and when the prices were read", () => {
    expect(DEEPSEEK_PRICES.source).toBe("https://api-docs.deepseek.com/quick_start/pricing");
    expect(DEEPSEEK_PRICES.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("costs a known split at the off-peak Flash price", () => {
    // 1000 x $0.003 + 2000 x $0.15 + 500 x $0.60, per million
    expect(deepseekCostUsd("deepseek-v4-flash", split, offPeak)).toBe(0.000603);
  });
  it("doubles at peak hours on a weekday, and not at the weekend", () => {
    expect(deepseekPeak(peak)).toBe(true);
    expect(deepseekCostUsd("deepseek-v4-flash", split, peak)).toBe(0.001206);
    expect(deepseekPeak(saturday)).toBe(false);
    expect(deepseekCostUsd("deepseek-v4-flash", split, saturday)).toBe(0.000603);
  });
  it("uses the Pro price for the Pro model", () => {
    // 1000 x $0.022 + 2000 x $0.66 + 500 x $1.98, per million
    expect(deepseekCostUsd("deepseek-v4-pro", split, offPeak)).toBe(0.002332);
  });
  it("leaves the cost empty with no token split or an unlisted model", () => {
    expect(deepseekCostUsd("deepseek-v4-flash", { output: 500 }, offPeak)).toBeNull();
    expect(deepseekCostUsd("deepseek-v4-flash", { cacheHit: null, cacheMiss: null, output: 500 }, offPeak)).toBeNull();
    expect(deepseekCostUsd("some-other-model", split, offPeak)).toBeNull();
  });
  it("is what a recorded call stores", () => {
    const call = { provider: "deepseek", model: "deepseek-v4-flash", outcome: "ok" as const, cacheHitTokens: 1000, cacheMissTokens: 2000, outputTokens: 500 };
    expect(callCostUsd(call, offPeak)).toBe(0.000603);
    expect(callCostUsd({ provider: "deepseek", model: "deepseek-v4-flash", outcome: "ok", outputTokens: 500 }, offPeak)).toBeNull();
    expect(callCostUsd({ ...call, outcome: "failed" }, offPeak)).toBe(0);
    expect(callCostUsd({ provider: "gateway", model: "google/gemini-3.8-flash", outcome: "ok", outputTokens: 500 }, offPeak)).toBe(0);
    expect(callCostUsd({ provider: "firecrawl", model: "page", outcome: "ok", costUsd: 0.006 }, offPeak)).toBe(0.006);
  });
});
