// Rate card: one price list shared with the picture and animation jobs.
export {
  CREDIT_USD, PAYMENT_FEE_RATE, TARGET_MARGIN, REFERENCE_WIDTH, referenceWidth, SMALLER_REFERENCES_FLAG, OWNER_SET, ANIMATION_CREDITS, PICTURE_COST_USD, TIER_MODEL,
  marginAt, creditsFor, pictureCredits, pictureCostUsd, rateCard, tierForModel, prepCostUsd,
  type PictureTier, type PictureAsk, type RateRow,
} from '../../supabase/functions/_shared/rateCard.ts';
