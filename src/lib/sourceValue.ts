/**
 * What a source brought in and what it cost, last 30 days. Pure rules, shared by the Sources page and super admin.
 * Figures come only from the guarded `get_topic_source_value` (owners) and `admin_feed_sources` (super admin).
 */
export interface SourceValueFigures { kept: number; credits: number; deepseek_calls?: number | null }
export interface SourceValue extends SourceValueFigures {
  kind: 'news' | 'events'; source_id: string; quiet_reads: number; last_new_at: string | null; listing: boolean;
  /** A new source's first check and how it was last read (news only). */
  first_check?: import('./sourceCheck').FirstCheck | null; added_at?: string | null; last_method?: string | null; last_error?: string | null; last_ai_pages?: number | null;
  /** Switched on for this feed, repeated failed reads, and its last six reads (newest first). */
  is_active?: boolean | null; needs_review?: boolean | null; reads?: import('./sourceStatus').SourceRead[] | null;
}

/** A source costs "far more" when each kept item costs more than this many times the feed's median. */
export const LOW_VALUE_TIMES = 5;

export function creditsLabel(credits: number): string {
  if (!(credits > 0)) return '0 credits';
  if (credits < 0.1) return 'under 0.1 credits';
  const n = credits.toFixed(1).replace(/\.0$/, '');
  return `${n} ${n === '1' ? 'credit' : 'credits'}`;
}

/** "12 kept · 3.4 credits · 30 days". DeepSeek reads have no price, so they show as 0 credits with a note. */
export function valueLine(v: SourceValueFigures): string {
  const note = !(v.credits > 0) && (v.deepseek_calls ?? 0) > 0 ? ' (DeepSeek)' : '';
  return `${v.kept} kept · ${creditsLabel(v.credits)}${note} · 30 days`;
}

/** The feed's median credits per kept item, across sources that used credits and kept something. Null when none did. */
export function medianCostPerKept(rows: SourceValueFigures[]): number | null {
  const costs = rows.filter((r) => r.credits > 0 && r.kept > 0).map((r) => r.credits / r.kept).sort((a, b) => a - b);
  if (costs.length === 0) return null;
  const mid = Math.floor(costs.length / 2);
  return costs.length % 2 ? costs[mid] ?? null : ((costs[mid - 1] ?? 0) + (costs[mid] ?? 0)) / 2;
}

/** Used credits and kept nothing, or each kept item cost more than 5× the feed's median. Free sources are never low value. */
export function isLowValue(v: SourceValueFigures, median: number | null, times = LOW_VALUE_TIMES): boolean {
  if (!(v.credits > 0)) return false;
  if (v.kept === 0) return true;
  return median != null && median > 0 && v.credits / v.kept > times * median;
}
