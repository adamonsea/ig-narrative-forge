// Style card: one description of a feed's picture look, shared with the illustration module.
export {
  STARTING_LOOKS, LOOKS, MAX_REFERENCES, MAX_DESCRIPTION, MAX_AVOID,
  cleanCard, styleCardFor, cardHasReferences, cardReferenceUrls, cardPromptLines, usesOwnLook, ownWords, lookForStyle, referenceFolder, sizedReferenceUrl,
  type StartingLook, type StoredStyleCard, type StyleCard, type LookPreset,
} from '../../supabase/functions/_shared/styleCard.ts';
