import { assertEquals } from 'https://deno.land/std@0.192.0/testing/asserts.ts';
import { canGatherSource, isArchivedFeed } from './liveFeeds.ts';

type State = { topic: { is_active: boolean; is_archived: boolean } | null; sourceActive: boolean; linkActive: boolean; sourceTopic?: string | null };
const service = (state: State) => ({
  from(table: string) {
    return {
      select() {
        const eq = () => ({
          eq,
          maybeSingle: async () => ({
            data: table === 'topics' ? state.topic : table === 'content_sources' ? { is_active: state.sourceActive, topic_id: state.sourceTopic === undefined ? 'feed' : state.sourceTopic } : { is_active: state.linkActive },
            error: null,
          }),
        });
        return { eq };
      },
    };
  },
});

Deno.test('archived feed is skipped and un-archiving immediately restores its source', async () => {
  const state: State = { topic: { is_active: true, is_archived: true }, sourceActive: true, linkActive: true };
  const db = service(state);
  assertEquals(await isArchivedFeed(db, 'feed'), true);
  assertEquals(await canGatherSource(db, 'feed', 'source'), false);
  state.topic = { is_active: true, is_archived: false };
  assertEquals(await isArchivedFeed(db, 'feed'), false);
  assertEquals(await canGatherSource(db, 'feed', 'source'), true);
});

Deno.test('deleted, switched-off, deactivated, orphaned and removed sources are skipped', async () => {
  const state: State = { topic: null, sourceActive: true, linkActive: true };
  const db = service(state);
  assertEquals(await isArchivedFeed(db, 'deleted-feed'), true);
  assertEquals(await isArchivedFeed(db, null), true);
  state.topic = { is_active: false, is_archived: false };
  assertEquals(await canGatherSource(db, 'feed', 'source'), false);
  state.topic = { is_active: true, is_archived: false };
  state.sourceActive = false;
  assertEquals(await canGatherSource(db, 'feed', 'source'), false);
  state.sourceActive = true;
  state.linkActive = false;
  assertEquals(await canGatherSource(db, 'feed', 'source'), false);
  state.sourceTopic = null;
  assertEquals(await canGatherSource(db, null, 'orphaned-source'), false);
  state.sourceTopic = 'feed';
  state.linkActive = true; // Re-adding reactivates the link.
  assertEquals(await canGatherSource(db, 'feed', 'source'), true);
});

Deno.test('every gather path is wired to the live-feed guard', async () => {
  const guarded = [
    'automated-scheduler', 'universal-topic-scraper', 'universal-scraper', 'multi-tenant-scraper',
    'unified-scraper', 'topic-aware-scraper', 'intelligent-scraper', 'beautiful-soup-scraper',
    'newsquest-arc-scraper', 'ai-scraper-recovery', 'content-extractor-multi-tenant', 'content-extractor',
    'discover-article-urls', 'firecrawl-scraper', 'screenshot-ai-scraper', 're-extract-articles',
    'scrape-whats-on', 'ingest-chamber-events', 'reddit-community-scheduler', 'reddit-community-processor',
    'uk-parliament-collector', 'generate-daily-roundup', 'generate-weekly-roundup', 'automated-roundup-notifier',
    'insight-card-scheduler', 'schedule-insight-cards', 'generate-story-momentum-cards',
    'generate-social-proof-cards', 'generate-quiz-questions', 'source-health-monitor',
    'validate-and-fix-sources', 'reactivate-and-test-source', 'universal-topic-automation',
    'daily-content-monitor', 'manual-topic-scrape', 'duplicate-prevention-scraper', 'hybrid-scraper',
  ];
  for (const name of guarded) {
    const source = await Deno.readTextFile(new URL(`../${name}/index.ts`, import.meta.url));
    assertEquals(/isArchivedFeed|canGatherSource|handleTopicGather|topics\.is_archived|\.eq\(['"]is_archived['"], false\)|topic\.is_archived|liveIds/.test(source), true, `${name} lacks a live-feed guard`);
  }
  const repair = await Deno.readTextFile(new URL('./sourceHealRuntime.ts', import.meta.url));
  assertEquals(/topic\.is_archived/.test(repair), true);
  const photos = await Deno.readTextFile(new URL('../scrape-whats-on/eventPhotos.ts', import.meta.url));
  assertEquals(/topics\.is_archived/.test(photos), true);
});
