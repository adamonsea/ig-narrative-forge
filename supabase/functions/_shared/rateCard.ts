/**
 * Rate card (pure, shared with the app via src/lib/rateCard.ts).
 * One place for what each picture and animation costs us and what it costs the owner.
 * Every price is derived from its provider cost at TARGET_MARGIN after the payment fee,
 * except the few listed in OWNER_SET, which the product owner fixed by hand.
 */

/** What one credit earns, in US dollars. */
export const CREDIT_USD = 0.02;
/** Payment fee taken off every sale. An allowance, not read from Stripe: check it against real payouts. */
export const PAYMENT_FEE_RATE = 0.04;
export const TARGET_MARGIN = 0.5;

/** Width reference pictures are sent at. Tested 20 Dec 2026: same look as full size, about a third cheaper. */
export const REFERENCE_WIDTH = 768;
export const SMALLER_REFERENCES_FLAG = 'smaller_picture_references';
/** No cached setting: every draw snapshots the live switch once. */
export async function smallerReferencesFor(service: { rpc: (name: string) => PromiseLike<{ data: unknown; error: unknown }> }): Promise<boolean> {
  const { data, error } = await service.rpc(SMALLER_REFERENCES_FLAG);
  if (error || typeof data !== 'boolean') throw new Error('Picture reference setting unavailable');
  return data;
}
export const referenceWidth = (smaller: boolean): number | undefined => smaller ? REFERENCE_WIDTH : undefined;

/** Text model used for picture prep, US dollars per million tokens. Check against the OpenAI invoice. */
export const PREP_MODEL = 'gpt-5.4-mini';
export const PREP_USD_PER_M = { input: 0.75, output: 4.5 };
export function prepCostUsd(inputTokens: number, outputTokens: number): number {
  return (inputTokens * PREP_USD_PER_M.input + outputTokens * PREP_USD_PER_M.output) / 1_000_000;
}

/** Margin left on a price after the payment fee. */
export function marginAt(credits: number, costUsd: number): number {
  const earned = credits * CREDIT_USD * (1 - PAYMENT_FEE_RATE);
  return earned <= 0 ? -Infinity : 1 - costUsd / earned;
}

/** Smallest whole number of credits that keeps TARGET_MARGIN on this cost. */
export function creditsFor(costUsd: number): number {
  const perCredit = CREDIT_USD * (1 - PAYMENT_FEE_RATE) * (1 - TARGET_MARGIN);
  return Math.max(1, Math.ceil(costUsd / perCredit - 1e-9));
}

export type PictureTier = 'standard' | 'premium';

/**
 * Provider cost per picture in US dollars, 1536x1024, measured 20 Dec 2026 from reported tokens
 * (prep calls included). `references` is the extra for up to three reference pictures sent at
 * REFERENCE_WIDTH.
 */
export const PICTURE_COST_USD = {
  standard: 0.0095,
  premium: 0.1735,
  satirical: 0.046,
  references: 0.0175,
  fullReferences: 0.0275,
} as const;

/** Provider cost per animation in US dollars (Replicate list prices, not measured). */
export const ANIMATION_COST_USD = { fast: 0.08, standard: 1.0 } as const;

export interface PictureAsk {
  tier: PictureTier;
  /** Reference pictures are attached (the feed's style card has some, or the house covers apply). */
  references: boolean;
  satirical?: boolean | undefined;
  smallerReferences?: boolean | undefined;
}

export function pictureCostUsd(ask: PictureAsk): number {
  const base = ask.satirical ? PICTURE_COST_USD.satirical : PICTURE_COST_USD[ask.tier];
  return base + (ask.references ? (ask.smallerReferences === false ? PICTURE_COST_USD.fullReferences : PICTURE_COST_USD.references) : 0);
}

/** Credits for one picture. Autopilot pictures are Standard pictures and cost the same. */
export function pictureCredits(ask: PictureAsk): number {
  return creditsFor(pictureCostUsd(ask));
}

/** Prices the product owner fixed by hand; reported, not derived. */
export const OWNER_SET: Record<string, number> = { 'animation.standard': 100 };

export const ANIMATION_CREDITS = {
  fast: creditsFor(ANIMATION_COST_USD.fast),
  standard: OWNER_SET['animation.standard'] ?? creditsFor(ANIMATION_COST_USD.standard),
} as const;

/** The tier a requested picture model maps to; the old middle tier now draws as Standard. */
export function tierForModel(model: string): PictureTier | null {
  if (model === 'gpt-image-2-high') return 'premium';
  if (model === 'gpt-image-2-low' || model === 'gpt-image-2-medium') return 'standard';
  return null;
}
export const TIER_MODEL: Record<PictureTier, string> = { standard: 'gpt-image-2-low', premium: 'gpt-image-2-high' };

export interface RateRow { key: string; label: string; costUsd: number; credits: number; ownerSet: boolean }

/** Every picture and animation price with its cost, for tests, the pricing page and reports. */
export function rateCard(smallerReferences = true): RateRow[] {
  const pic = (key: string, label: string, ask: PictureAsk): RateRow =>
    ({ key, label, costUsd: pictureCostUsd({ ...ask, smallerReferences }), credits: pictureCredits({ ...ask, smallerReferences }), ownerSet: false });
  return [
    pic('picture.standard', 'Standard illustration', { tier: 'standard', references: false }),
    pic('picture.standard.refs', 'Standard illustration with reference pictures', { tier: 'standard', references: true }),
    pic('picture.premium', 'Premium illustration', { tier: 'premium', references: false }),
    pic('picture.premium.refs', 'Premium illustration with reference pictures', { tier: 'premium', references: true }),
    pic('picture.satirical', 'Satirical cartoon', { tier: 'standard', references: false, satirical: true }),
    pic('picture.satirical.refs', 'Satirical cartoon with reference pictures', { tier: 'standard', references: true, satirical: true }),
    { key: 'animation.fast', label: 'Short animation', costUsd: ANIMATION_COST_USD.fast, credits: ANIMATION_CREDITS.fast, ownerSet: false },
    { key: 'animation.standard', label: 'High quality animation', costUsd: ANIMATION_COST_USD.standard, credits: ANIMATION_CREDITS.standard, ownerSet: 'animation.standard' in OWNER_SET },
  ];
}
