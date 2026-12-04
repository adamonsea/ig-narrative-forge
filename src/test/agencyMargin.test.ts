import { describe, expect, it } from "vitest";
import { AGENCY_PACKS } from "@/lib/agencyPricing";
import { creditValue, monthlyMargin, packMargin } from "@/lib/agencyMargin";

describe("agency pricing", () => {
  it("Small/Medium/Large packs keep at least 50% gross margin after provider cost and Stripe fees", () => {
    for (const p of AGENCY_PACKS.filter((x) => x.id !== "extra500")) {
      expect(packMargin(p.credits, p.price.GBP / 100, "GBP")).toBeGreaterThanOrEqual(0.5);
      expect(packMargin(p.credits, p.price.SEK / 100, "SEK")).toBeGreaterThanOrEqual(0.5);
    }
  });
  it("Extra 500 pack clears 50% too", () => {
    const p = AGENCY_PACKS.find((x) => x.id === "extra500")!;
    expect(packMargin(p.credits, p.price.GBP / 100, "GBP")).toBeGreaterThanOrEqual(0.5);
    expect(packMargin(p.credits, p.price.SEK / 100, "SEK")).toBeGreaterThanOrEqual(0.5);
  });
  it("money value uses the agency's own last pack price", () => {
    expect(creditValue(1000, "GBP", { amount: 100, credits: 4400 })).toBeCloseTo(22.73, 2);
  });
  it("margin subtracts fees, provider cost and attributed overheads only", () => {
    const m = monthlyMargin({ payments: [{ amount: 49, currency: "GBP" }], providerUsd: 0, overheads: [{ monthly_cost: 10, currency: "GBP", curatr_share_pct: 50 }] });
    expect(m.revenue).toBe(49);
    expect(m.margin).toBeCloseTo(49 - (49 * 0.0325 + 0.2) - 5, 5);
  });
});
