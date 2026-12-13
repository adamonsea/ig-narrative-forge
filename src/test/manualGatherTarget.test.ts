import { describe, expect, it } from 'vitest';
import { manualGatherOutcome, manualGatherTarget } from '../../supabase/functions/_shared/manualGather';

describe('manual Gather execution scope', () => {
  it('reads only the news source stored in the request', () => {
    expect(manualGatherTarget('feed', { source_id: 'news-one', source_kind: 'news' })).toEqual({
      name: 'universal-topic-scraper', body: { topicId: 'feed', forceRescrape: true, sourceIds: ['news-one'], singleSourceMode: true, maxSources: 1 },
    });
  });
  it('preserves whole-feed Gather when no source was selected', () => {
    expect(manualGatherTarget('feed', { source_id: null, source_kind: 'news' }).body).toEqual({ topicId: 'feed', forceRescrape: true });
  });
  it('reads only the event source stored in the request', () => {
    expect(manualGatherTarget('feed', { source_id: 'events-one', source_kind: 'events' })).toEqual({ name: 'scrape-whats-on', body: { action: 'refresh', sourceId: 'events-one' } });
    expect(() => manualGatherTarget('feed', { source_id: null, source_kind: 'events' })).toThrow();
  });
  it('does not report partial completion or an unavailable feed as success', () => {
    expect(manualGatherOutcome({ success: true, summary: { failedSources: 1, totalArticlesStored: 2 } }, 'news')).toEqual({ ok: false, stories: 2 });
    expect(manualGatherOutcome({ success: true, skipped: true }, 'news').ok).toBe(false);
    expect(manualGatherOutcome({ success: true, error: 'unreadable', found: 0 }, 'events').ok).toBe(false);
  });
  it('uses stored story counts, including zero, rather than discovered stories', () => {
    expect(manualGatherOutcome({ success: true, summary: { totalArticlesStored: 0 }, totalArticles: 20 }, 'news')).toEqual({ ok: true, stories: 0 });
    expect(manualGatherOutcome({ success: true, found: 5 }, 'events')).toEqual({ ok: true, stories: 5 });
  });
});