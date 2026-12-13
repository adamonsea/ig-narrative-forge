import { describe, expect, it } from 'vitest';
import { gatherFailure, gatherResult } from '@/lib/gatherFeedback';

describe('Gather feedback', () => {
  it('does not claim success when automation contains a failed topic', () => {
    expect(gatherResult({ success: true, results: [{ success: false }] }).ok).toBe(false);
  });
  it('does not claim success for partial scraper failures', () => {
    expect(gatherResult({ success: true, summary: { failedSources: 1 } }).ok).toBe(false);
  });
  it('reads the standard scraper stored total', () => {
    expect(gatherResult({ success: true, summary: { totalArticlesStored: 2 } }).message).toBe('2 stories sent to the Story pool.');
  });
  it('preserves a zero stored total rather than substituting scraped articles', () => {
    expect(gatherResult({ success: true, articlesStored: 0, articlesScraped: 8 }).message).toBe('No new stories.');
  });
  it('keeps cooldowns non-failing', () => {
    expect(gatherResult({ status: 'skipped_cooldown' }).ok).toBe(true);
  });
  it('does not expose service errors or encourage an immediate duplicate run', () => {
    expect(gatherFailure(new Error('Edge Function returned a non-2xx status code'))).toBe("Gather couldn't confirm completion. Check the Story pool before trying again.");
  });
  it('rejects an empty reply', () => expect(gatherResult(null).ok).toBe(false));
  it('does not claim completion for an automation run that skipped every feed', () => {
    expect(gatherResult({ success: true, topicsProcessed: 0, results: [] }).message).toBe('No sources were gathered.');
  });
  it('names the incomplete source without exposing its technical error', () => {
    expect(gatherResult({ success: true, results: [{ success: false, sourceResults: [{ sourceName: 'Slow news', success: false }] }] }).message)
      .toBe("Slow news didn't confirm completion. Check the Story pool before trying again.");
  });
});