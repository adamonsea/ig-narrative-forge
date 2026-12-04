// Pure agency money rules: margin line for the admin screen and money value of credits for exports.
import { AGENCY_COST_BASIS, AGENCY_PACKS, type AgencyCurrency } from "./agencyPricing";

export interface Overhead { monthly_cost: number; currency: string; curatr_share_pct: number }

/** Convert an amount to GBP using the config's rate assumptions. */
export function toGbp(amount: number, currency: string): number {
  const c = currency.toUpperCase();
  if (c === "GBP") return amount;
  if (c === "USD") return amount / AGENCY_COST_BASIS.usdPerGbp;
  if (c === "SEK") return amount / AGENCY_COST_BASIS.sekPerGbp;
  return amount;
}

/** Stripe fee allowance for one payment (major units, same currency). */
export function feeFor(amount: number, currency: AgencyCurrency): number {
  const f = AGENCY_COST_BASIS.fees[currency];
  return amount > 0 ? amount * f.pct + f.fixedMinor / 100 : 0;
}

/** Monthly margin in GBP: revenue minus provider costs, Stripe fees and attributed overheads. */
export function monthlyMargin(input: {
  payments: { amount: number; currency: AgencyCurrency }[];
  providerUsd: number;
  overheads: Overhead[];
}) {
  const revenue = input.payments.reduce((s, p) => s + toGbp(p.amount, p.currency), 0);
  const fees = input.payments.reduce((s, p) => s + toGbp(feeFor(p.amount, p.currency), p.currency), 0);
  const provider = toGbp(input.providerUsd, "USD");
  const overheads = input.overheads.reduce((s, o) => s + toGbp(Number(o.monthly_cost) * (Number(o.curatr_share_pct) / 100), o.currency), 0);
  const margin = revenue - fees - provider - overheads;
  return { revenue, fees, provider, overheads, margin, pct: revenue > 0 ? margin / revenue : null };
}

/** Money value of credits at the agency's own pack price (latest card/invoice pack price per credit, else the smallest pack). */
export function creditValue(credits: number, currency: AgencyCurrency, lastPaid?: { amount: number; credits: number } | null): number {
  const perCredit = lastPaid && lastPaid.credits > 0 && lastPaid.amount > 0
    ? lastPaid.amount / lastPaid.credits
    : (AGENCY_PACKS[0]?.price[currency] ?? 0) / 100 / (AGENCY_PACKS[0]?.credits ?? 1);
  return Math.round(credits * perCredit * 100) / 100;
}

/** Gross margin for a pack at worst-case provider cost per credit. */
export function packMargin(credits: number, priceMajor: number, currency: AgencyCurrency): number {
  const costGbp = credits * AGENCY_COST_BASIS.providerUsdPerCredit / AGENCY_COST_BASIS.usdPerGbp;
  const cost = currency === "GBP" ? costGbp : costGbp * AGENCY_COST_BASIS.sekPerGbp;
  return (priceMajor - feeFor(priceMajor, currency) - cost) / priceMajor;
}
