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

/** Unified rate card: 1 credit = 2¢, priced at ~50% gross margin. */
export const IMAGE_CREDIT_COSTS = {
  'gpt-image-2-low': 1,
  'gpt-image-2-medium': 4,
  'gpt-image-2-high': 17,
} as const;

/** Satirical cartoon: joke writer + Sunburst medium, priced at 2x provider cost. */
export const SATIRICAL_IMAGE_CREDIT_COST = 4;

export const ANIMATION_CREDIT_COSTS = { fast: 8, standard: 50 } as const;
export const REEL_CREDIT_COST = 5;
export const AUDIO_BRIEFING_CREDIT_COST = 30;
