/**
 * DeepSeek's published prices and the cost of one call (pure). Checked by src/test/deepseekPrices.test.ts.
 * Prices were read from the official page below on the date given; re-read the page before changing them.
 */
export const DEEPSEEK_PRICES = {
  checked: '2026-12-25',
  source: 'https://api-docs.deepseek.com/quick_start/pricing',
  /** US dollars per 1M tokens at peak hours. */
  peak: {
    flash: { cacheHit: 0.006, cacheMiss: 0.3, output: 1.2 },
    pro: { cacheHit: 0.044, cacheMiss: 1.32, output: 3.96 },
  },
  /** Off-peak is half the peak rate. */
  offPeakShare: 0.5,
} as const;

/** Peak hours, UTC, Monday to Friday. Chinese public holidays are off-peak all day; we can't know them, so a holiday is costed at peak. */
const PEAK_HOURS_UTC: readonly (readonly [number, number])[] = [[1, 4], [6, 10]];

type Tier = keyof typeof DEEPSEEK_PRICES.peak;
/** Model names as we send them. The retired v4-flash names are served and billed as Flash. */
const MODEL_TIER: Record<string, Tier> = {
  'deepseek-flash': 'flash',
  'deepseek-v4-flash': 'flash',
  'deepseek-v4-flash-vision-exp': 'flash',
  'deepseek-v4-pro': 'pro',
};

export function deepseekPeak(at: Date): boolean {
  const day = at.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = at.getUTCHours() + at.getUTCMinutes() / 60;
  return PEAK_HOURS_UTC.some(([from, to]) => hour >= from && hour < to);
}

export interface TokenSplit { cacheHit?: number | null | undefined; cacheMiss?: number | null | undefined; output?: number | null | undefined }

const whole = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** US dollars for one call, or null when the model is not on the price list or the reply gave no token split. Never a guess. */
export function deepseekCostUsd(model: string, split: TokenSplit, at: Date = new Date()): number | null {
  const tier = MODEL_TIER[model];
  if (!tier || !whole(split.cacheHit) || !whole(split.cacheMiss) || !whole(split.output)) return null;
  const p = DEEPSEEK_PRICES.peak[tier];
  const rate = deepseekPeak(at) ? 1 : DEEPSEEK_PRICES.offPeakShare;
  const usd = ((split.cacheHit * p.cacheHit + split.cacheMiss * p.cacheMiss + split.output * p.output) / 1e6) * rate;
  return Math.round(usd * 1e6) / 1e6;
}
