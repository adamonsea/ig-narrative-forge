import {
  ANIMATION_CREDIT_COSTS,
  AUDIO_BRIEFING_CREDIT_COST,
  IMAGE_CREDIT_COSTS,
  PRO_MONTHLY_CREDITS,
  PRO_PRICE,
  REEL_CREDIT_COST,
  SATIRICAL_IMAGE_CREDIT_COST,
} from './billing';
import { pictureCredits } from './rateCard';
import { OWNER_PACK_FROM } from './agencyPricing';

const TOP_UP_CREDITS = OWNER_PACK_FROM.credits;
const TOP_UP_PRICE_GBP = OWNER_PACK_FROM.price.GBP / 100;

/** The picture the estimates use: a Standard illustration in the default look, which sends reference pictures. */
export const STANDARD_ILLUSTRATION_CREDITS = IMAGE_CREDIT_COSTS.standardWithReferences;

/** Monthly Pro cost (GBP) for a number of illustrations, buying top-ups for anything over the allowance. */
export function monthlyCostForIllustrations(illustrations: number, creditsEach = STANDARD_ILLUSTRATION_CREDITS): number {
  const extraCredits = Math.max(0, illustrations * creditsEach - PRO_MONTHLY_CREDITS);
  const topUps = Math.ceil(extraCredits / TOP_UP_CREDITS);
  return PRO_PRICE.month + topUps * TOP_UP_PRICE_GBP;
}

export interface ScaleRow { perDay: number; perMonth: number; cost: number; firstRow: boolean }

/** Steps follow each extra top-up, so every row is a real price point. */
export function scalingRows(creditsEach = STANDARD_ILLUSTRATION_CREDITS): ScaleRow[] {
  const included = Math.floor(PRO_MONTHLY_CREDITS / creditsEach);
  const perTopUp = Math.floor(TOP_UP_CREDITS / creditsEach);
  const months = [included, included + perTopUp, included + 2 * perTopUp, included + 3 * perTopUp, 1000];
  return months.map((perMonth, i) => ({
    perDay: Math.round(perMonth / 30),
    perMonth,
    cost: monthlyCostForIllustrations(perMonth, creditsEach),
    firstRow: i === 0,
  }));
}

export function creditPriceList(smallerReferences = true) { return [
  { use: 'Standard illustration (and Autopilot pictures)', credits: IMAGE_CREDIT_COSTS.standard },
  { use: 'Standard illustration with reference pictures', credits: pictureCredits({ tier: 'standard', references: true, smallerReferences }) },
  { use: 'Premium illustration', credits: IMAGE_CREDIT_COSTS.premium },
  { use: 'Premium illustration with reference pictures', credits: pictureCredits({ tier: 'premium', references: true, smallerReferences }) },
  { use: 'Satirical cartoon', credits: SATIRICAL_IMAGE_CREDIT_COST },
  { use: 'Social reel', credits: REEL_CREDIT_COST },
  { use: 'Short animation', credits: ANIMATION_CREDIT_COSTS.fast },
  { use: 'Audio briefing', credits: AUDIO_BRIEFING_CREDIT_COST },
].map((row) => ({ ...row, perAllowance: Math.floor(PRO_MONTHLY_CREDITS / row.credits) }));

}
export const CREDIT_PRICE_LIST = creditPriceList();
