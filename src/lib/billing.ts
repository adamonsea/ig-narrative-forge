import { ANIMATION_CREDITS, pictureCredits } from './rateCard';

export const BILLING_COPY = {
  freeLabel: 'Free',
  proLabel: 'Pro',
  privateNote: 'Your feed stays private until you publish.',
  distributionTitle: 'Ready to share this feed?',
  distributionBody: 'Pro unlocks publishing and every distribution channel.',
  trialCredits: 'You have enough credits to try your first premium image.',
  freeNoCredits: 'You’ve used your trial credits. Pro includes a monthly creative allowance.',
  proNoCredits: 'Add credits to keep creating.',
} as const;

/** Pro price in GBP. */
export const PRO_PRICE = { month: 15, year: 150 } as const;
export const PRO_MONTHLY_CREDITS = 1000;
export const WELCOME_CREDITS = 20;
// Top-up packs live in the shared pack list (OWNER_PACKS, src/lib/agencyPricing.ts).

/** Picture and animation prices come from the shared rate card (rateCard.ts): cost at a 50% margin after the payment fee. */
export const IMAGE_CREDIT_COSTS = {
  standard: pictureCredits({ tier: 'standard', references: false }),
  standardWithReferences: pictureCredits({ tier: 'standard', references: true }),
  premium: pictureCredits({ tier: 'premium', references: false }),
  premiumWithReferences: pictureCredits({ tier: 'premium', references: true }),
} as const;

export const SATIRICAL_IMAGE_CREDIT_COST = pictureCredits({ tier: 'standard', references: false, satirical: true });

export const ANIMATION_CREDIT_COSTS = ANIMATION_CREDITS;
export const REEL_CREDIT_COST = 5;
export const AUDIO_BRIEFING_CREDIT_COST = 30;
