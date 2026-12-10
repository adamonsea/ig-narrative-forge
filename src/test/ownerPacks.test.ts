import { describe, expect, it } from "vitest";
import { AGENCY_PACKS, OWNER_PACKS, OWNER_PACK_FROM, bestValuePack, ownerPack } from "@/lib/agencyPricing";
import { PRO_PRICE } from "@/lib/billing";
import { ownerTopUpCredits } from "../../supabase/functions/_shared/ownerTopUp";

describe("one pack list", () => {
  it("owners get Extra 500 £12, Small 4,400 £100, Medium 11,000 £250; Large stays agency-only", () => {
    expect(OWNER_PACKS.map((p) => [p.id, p.credits, p.price.GBP])).toEqual([
      ["extra500", 500, 1200], ["small", 4400, 10000], ["medium", 11000, 25000],
    ]);
    expect(AGENCY_PACKS.map((p) => p.id)).toEqual(["extra500", "small", "medium", "large"]);
    expect(ownerPack("large")).toBeNull();
  });
  it("top-ups start from £12 and Pro is £15 / £150", () => {
    expect(OWNER_PACK_FROM.price.GBP).toBe(1200);
    expect(PRO_PRICE).toEqual({ month: 15, year: 150 });
  });
  it("best value is the lowest price per credit", () => {
    expect(bestValuePack(OWNER_PACKS)?.id).toBe("small");
    expect(bestValuePack(OWNER_PACKS.slice(0, 1))).toBeNull();
  });
});

describe("owner top-up credits come from the config", () => {
  const paid = { id: "cs_1", mode: "payment", payment_status: "paid" };
  it("uses the pack, ignoring any credits claim", () => {
    expect(ownerTopUpCredits({ ...paid, metadata: { kind: "top_up", pack_id: "small", credits: "999999" } })).toBe(4400);
  });
  it("grants nothing for unpaid, unknown or agency-only packs", () => {
    expect(ownerTopUpCredits({ ...paid, payment_status: "unpaid", metadata: { kind: "top_up", pack_id: "small" } })).toBe(0);
    expect(ownerTopUpCredits({ ...paid, metadata: { kind: "top_up", pack_id: "large" } })).toBe(0);
    expect(ownerTopUpCredits({ ...paid, metadata: { kind: "subscription" } })).toBe(0);
  });
  it("older sessions without a pack keep their 500 credits", () => {
    expect(ownerTopUpCredits({ ...paid, metadata: { kind: "top_up" } })).toBe(500);
  });
});
