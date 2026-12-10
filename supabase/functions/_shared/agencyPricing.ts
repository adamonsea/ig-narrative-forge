/**
 * Agency pricing: the ONE place for agency subscription prices, included credits and packs.
 * Plain TypeScript with no imports: read by edge functions and the web app (src/lib/agencyPricing.ts).
 * A credit is the same unit everywhere; only prices differ by currency. Amounts are in minor units.
 */
export type AgencyCurrency = 'GBP' | 'SEK';

/** Monthly subscription per active agency feed. */
export const AGENCY_FEED_PRICE: Record<AgencyCurrency, number> = { GBP: 4900, SEK: 64900 };
/** Credits included per feed per paid period (no rollover). */
export const AGENCY_INCLUDED_CREDITS = 1000;
/** A written story on an agency feed costs this many credits; pictures keep their own rates. */
export const AGENCY_STORY_CREDITS = 1;
/** What the included credits buy, as shown to agencies. */
export const AGENCY_INCLUDED_LABEL = 'Up to 500 stories and 125 new illustrations';

/** The ONE credit pack list, shared by agencies and Pro owners. `owner` = also sold to Pro owners (in GBP). */
export interface AgencyPack { id: string; name: string; credits: number; price: Record<AgencyCurrency, number>; owner?: boolean }
export const AGENCY_PACKS: AgencyPack[] = [
  { id: 'extra500', name: 'Extra 500', credits: 500, price: { GBP: 1200, SEK: 16500 }, owner: true },
  { id: 'small', name: 'Small', credits: 4400, price: { GBP: 10000, SEK: 140000 }, owner: true },
  { id: 'medium', name: 'Medium', credits: 11000, price: { GBP: 25000, SEK: 350000 }, owner: true },
  { id: 'large', name: 'Large', credits: 22000, price: { GBP: 50000, SEK: 700000 } },
];
export const agencyPack = (id: string) => AGENCY_PACKS.find((p) => p.id === id) ?? null;

/** Packs a Pro owner can buy, always priced in GBP. */
export const OWNER_PACKS = AGENCY_PACKS.filter((p) => p.owner);
export const ownerPack = (id: string | null | undefined) => OWNER_PACKS.find((p) => p.id === id) ?? null;
/** Smallest owner pack, for "top-ups from £x" copy. */
export const OWNER_PACK_FROM = OWNER_PACKS.reduce((a, b) => (b.price.GBP < a.price.GBP ? b : a));
/** The pack with the lowest price per credit in a currency (ties go to the smaller pack). */
export const bestValuePack = (packs: AgencyPack[], currency: AgencyCurrency = 'GBP') =>
  packs.length < 2 ? null : packs.reduce((a, b) => (b.price[currency] / b.credits < a.price[currency] / a.credits ? b : a));

/** Margin inputs (reviewed quarterly). Worst-case provider cost per credit and Stripe fee allowance. */
export const AGENCY_COST_BASIS = {
  providerUsdPerCredit: 0.0131,
  usdPerGbp: 1.26,
  sekPerGbp: 13.5,
  fees: {
    GBP: { pct: 0.0325, fixedMinor: 20 },
    SEK: { pct: 0.045, fixedMinor: 270 },
  } as Record<AgencyCurrency, { pct: number; fixedMinor: number }>,
};

export const formatAgencyMoney = (minor: number, currency: AgencyCurrency) =>
  currency === 'GBP' ? `£${(minor / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 })}` : `${Math.round(minor / 100).toLocaleString('sv-SE')} kr`;
