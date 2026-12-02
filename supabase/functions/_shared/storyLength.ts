/** Editorial lengths for new summaries. Shared by workspace and writer. */
export type FeedStoryLength = 'adaptive' | 'snapshot' | 'brief' | 'standard' | 'indepth' | 'extensive';
export const STORY_LENGTHS = [
  { value: 'adaptive', label: 'Adaptive', slides: 5, bodyWords: 37 },
  { value: 'snapshot', label: 'Snapshot', slides: 2, bodyWords: 45 },
  { value: 'brief', label: 'Brief', slides: 3, bodyWords: 40 },
  { value: 'standard', label: 'Rich', slides: 5, bodyWords: 37 },
  { value: 'indepth', label: 'In-depth', slides: 7, bodyWords: 40 },
  { value: 'extensive', label: 'Extended', slides: 12, bodyWords: 40 },
] as const;
const LEGACY_LENGTHS: Record<string, number> = { short: 4, tabloid: 6, indepth: 8, extensive: 12 };
export interface StorySignals { wordCount?: number; relevance?: number; quality?: number }
export interface AdaptiveCardLimits { minCards: number; maxCards: number }
export const ADAPTIVE_CARD_RANGE = { min: 2, max: 12 } as const;
export const DEFAULT_ADAPTIVE_CARD_LIMITS: AdaptiveCardLimits = { minCards: 2, maxCards: 5 };

/** News-summary policy only; a future owned-content policy must not inherit this implicitly. */
export function adaptiveCardLimits(minCards: unknown = 2, maxCards: unknown = 5): AdaptiveCardLimits {
  const bounded = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value)
    ? Math.max(ADAPTIVE_CARD_RANGE.min, Math.min(ADAPTIVE_CARD_RANGE.max, Math.round(value))) : fallback;
  const min = bounded(minCards, DEFAULT_ADAPTIVE_CARD_LIMITS.minCards);
  return { minCards: min, maxCards: Math.max(min, bounded(maxCards, DEFAULT_ADAPTIVE_CARD_LIMITS.maxCards)) };
}

/** Move the other end along when an editor crosses it, so saves are always ordered and atomic. */
export function updateAdaptiveCardLimits(limits: AdaptiveCardLimits, field: keyof AdaptiveCardLimits, value: number): AdaptiveCardLimits {
  const next = adaptiveCardLimits(value, value).minCards;
  return field === 'minCards'
    ? { minCards: next, maxCards: Math.max(next, limits.maxCards) }
    : { minCards: Math.min(next, limits.minCards), maxCards: next };
}
/** Adaptive: short source -> Snapshot; long, relevant, well-reported -> Rich; otherwise Brief. Scores are 0-100. */
export function adaptiveStoryLength({ wordCount = 0, relevance = 0, quality = 0 }: StorySignals = {}): 'snapshot' | 'brief' | 'standard' {
  if (wordCount > 0 && wordCount < 250) return 'snapshot';
  if (wordCount >= 500 && relevance >= 70 && quality >= 70) return 'standard';
  return 'brief';
}
export function storyLengthRules(feedLength: unknown, override?: string | null, snippet = false, signals?: StorySignals, adaptiveLimits?: Partial<AdaptiveCardLimits>) {
  const chosen = feedLength === 'adaptive' ? adaptiveStoryLength(signals) : feedLength;
  const preset = STORY_LENGTHS.find(p => p.value === chosen && p.value !== 'adaptive') ?? STORY_LENGTHS[3];
  const inherited = !override || override === 'feed';
  const bounds = adaptiveCardLimits(adaptiveLimits?.minCards, adaptiveLimits?.maxCards);
  const adaptive = inherited && feedLength === 'adaptive';
  const slides = adaptive ? Math.min(bounds.maxCards, Math.max(bounds.minCards, preset.slides))
    : inherited ? preset.slides : LEGACY_LENGTHS[override] ?? preset.slides;
  const limit = snippet ? Math.min(slides, 3) : slides;
  return {
    slides: limit,
    bodyWords: adaptive && slides > 5 ? 40 : inherited ? preset.bodyWords : 40,
    slideType: adaptive ? (limit <= 4 ? 'short' : limit <= 6 ? 'tabloid' : limit <= 8 ? 'indepth' : 'extensive')
      : inherited ? ({ adaptive: 'tabloid', snapshot: 'short', brief: 'short', standard: 'tabloid', indepth: 'indepth', extensive: 'extensive' } as const)[preset.value] : override ?? 'tabloid',
  };
}
/** Extra words a body slide may run over before a story is refused (old prompts allowed ~45). */
export const STORY_LENGTH_TOLERANCE = 8;

export function withinStoryLength(slides: readonly { content: string }[], count: number, bodyWords: number) {
  return slides.length <= count && slides.every((slide, i) => i === 0 || slide.content.trim().split(/\s+/).filter(Boolean).length <= bodyWords);
}
