import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { allowedCategories, readAnswers, suggestEventClusters } from './categoryCheck.ts';

Deno.test('only the feed\'s own categories are accepted from the model', () => {
  const allowed = allowedCategories([]);
  const a = readAnswers('{"results":[{"i":0,"category":"music"},{"i":1,"category":"comedy"},{"i":2,"category":"Film"},{"i":9,"category":"sport"}]}', 3, allowed);
  assertEquals([...a.entries()], [[0, 'music'], [2, 'film']]);
});

Deno.test('spare categories count once the feed has added them', () => {
  const a = readAnswers('{"results":[{"i":0,"category":"comedy"}]}', 1, allowedCategories(['comedy']));
  assertEquals(a.get(0), 'comedy');
});

Deno.test('"other" and broken answers leave events as they are', () => {
  assertEquals(readAnswers('{"results":[{"i":0,"category":"other"}]}', 1, allowedCategories([])).size, 0);
  assertEquals(readAnswers('not json', 1, allowedCategories([])).size, 0);
  assertEquals(readAnswers('```json\n[{"i":0,"category":"markets"}]\n```', 1, allowedCategories([])).get(0), 'markets');
});

import { cleanTags, normaliseTag, rankTags, readTagAnswers, tagPrompt } from '../_shared/taxonomy.ts';
Deno.test('tag variants merge onto the base term', () => {
  assertEquals(['Xmas', 'festive', 'Yuletide', 'Christmas'].map(normaliseTag), ['christmas', 'christmas', 'christmas', 'christmas']);
});
Deno.test('tags are lower-case, deduped, max three', () => {
  assertEquals(cleanTags(['Live Music', 'gig', 'Beer Festival', 'family']), ['live music', 'beer festival', 'family']);
});
Deno.test('malformed tag answers are skipped', () => {
  assertEquals(readTagAnswers('nope', 2).size, 0);
  assertEquals([...readTagAnswers('{"results":[{"i":0,"tags":["Xmas"]},{"i":9,"tags":["x"]}]}', 2)], [[0, ['christmas']]]);
});
Deno.test('tag prompt offers the feed\'s existing tags first', () => {
  assertEquals(tagPrompt({ existingTags: ['christmas', 'live music'] }).includes('already uses: christmas, live music'), true);
  assertEquals(rankTags([['a'], ['b', 'a'], null]), ['a', 'b']);
});

import { clusterName, clusterThreshold, pickClusterSuggestions, subjectWords, VAGUE_CLUSTER_TAGS } from '../_shared/taxonomy.ts';
Deno.test('strong themes are biggest first and canonical variants share membership', () => {
  const ev = [['christmas'], ['christmas', 'family'], ['xmas'], ['family'], ['family'], ['family'], ['comedy']].map((tags) => ({ tags }));
  assertEquals(pickClusterSuggestions(ev, [], new Set()), [{ tag: 'family', tags: ['family'], count: 4 }, { tag: 'christmas', tags: ['christmas'], count: 3 }]);
});
Deno.test('active or dismissed clusters are never suggested again', () => {
  const ev = [['christmas'], ['christmas'], ['christmas']].map((tags) => ({ tags }));
  assertEquals(pickClusterSuggestions(ev, [{ tags: ['christmas'] }], new Set()), []);
});
Deno.test('the feed\'s own subject is never a cluster', () => {
  const ev = [['eastbourne'], ['eastbourne'], ['eastbourne events']].map((tags) => ({ tags }));
  assertEquals(pickClusterSuggestions(ev.concat(ev), [], subjectWords('Eastbourne Briefing', 'Eastbourne', 'eastbourne')), []);
  assertEquals(clusterName('live music'), 'Live music');
});

Deno.test('minimum is eight events or fifteen percent rounded up, whichever is smaller', () => {
  assertEquals(clusterThreshold(100), 8);
  assertEquals(clusterThreshold(20), 3);
  assertEquals(clusterThreshold(10), 2);
  const events = Array.from({ length: 100 }, (_, i) => ({ tags: i < 7 ? ['comedy'] : [] }));
  assertEquals(pickClusterSuggestions(events, [], new Set()), []);
  events[7] = { tags: ['comedy'] };
  assertEquals(pickClusterSuggestions(events, [], new Set()), [{ tag: 'comedy', tags: ['comedy'], count: 8 }]);
});

Deno.test('small feeds can suggest a theme at fifteen percent', () => {
  const events = Array.from({ length: 20 }, (_, i) => ({ tags: i < 3 ? ['fringe'] : [] }));
  assertEquals(pickClusterSuggestions(events, [], new Set()), [{ tag: 'fringe', tags: ['fringe'], count: 3 }]);
});

Deno.test('most smaller-group events overlapping folds tags and dedupes the event count', () => {
  const events = Array.from({ length: 30 }, (_, i) => ({ tags: i < 10 ? ['christmas', ...(i < 4 ? ['carols'] : []), ...(i < 3 ? ['panto'] : [])] : i === 10 ? ['carols'] : [] }));
  assertEquals(pickClusterSuggestions(events, [], new Set()), [{ tag: 'christmas', tags: ['christmas', 'carols', 'panto'], count: 11 }]);
});

Deno.test('half overlap is not a majority and unrelated groups remain separate', () => {
  const events = Array.from({ length: 20 }, (_, i) => ({ tags: [...(i < 6 ? ['family'] : []), ...(i < 2 || (i >= 6 && i < 8) ? ['children'] : [])] }));
  assertEquals(pickClusterSuggestions(events, [], new Set()).map((g) => g.tag), ['family', 'children']);
});

Deno.test('the nine vague tags are never suggested regardless of size', () => {
  assertEquals([...VAGUE_CLUSTER_TAGS], ['social', 'business', 'party', 'workshop', 'event', 'meeting', 'talk', 'misc', 'other']);
  const events = Array.from({ length: 20 }, () => ({ tags: [...VAGUE_CLUSTER_TAGS] }));
  assertEquals(pickClusterSuggestions(events, [], new Set()), []);
});

Deno.test('decided groups absorb duplicates without being changed or re-suggested', () => {
  const events = Array.from({ length: 10 }, (_, i) => ({ tags: ['christmas', ...(i < 4 ? ['carols'] : [])] }));
  const decided = [{ tags: ['christmas'] }];
  assertEquals(pickClusterSuggestions(events, decided, new Set()), []);
  assertEquals(decided, [{ tags: ['christmas'] }]);
});

for (const status of ['active', 'dismissed']) {
  Deno.test(`refresh guards every write against a concurrent ${status} decision`, async () => {
    const writes: { operation: string; filters: [string, unknown][]; options?: unknown }[] = [];
    const existing = [{ id: 'old', name: 'Party', tags: ['party'], status: 'suggested' }, { id: 'decision', name: 'Family', tags: ['family'], status }];
    const db = {
      from(table: string) {
        let operation = 'read';
        let options: unknown;
        const filters: [string, unknown][] = [];
        const chain = {
          select: () => chain, gte: () => chain, in: () => chain, order: () => chain, range: () => chain, maybeSingle: () => chain,
          eq: (key: string, value: unknown) => { filters.push([key, value]); return chain; },
          delete: () => { operation = 'delete'; return chain; },
          update: () => { operation = 'update'; return chain; },
          upsert: (_rows: unknown, opts: unknown) => { operation = 'upsert'; options = opts; return chain; },
          then(resolve: (value: unknown) => unknown) {
            if (operation !== 'read') writes.push({ operation, filters, options });
            const data = table === 'events' ? Array.from({ length: 10 }, () => ({ tags: ['christmas'] }))
              : table === 'topics' ? { name: 'Test feed', region: null, slug: 'test' } : existing;
            return Promise.resolve(resolve({ data, error: null }));
          },
        };
        return chain;
      },
    };
    assertEquals(await suggestEventClusters(db, 'feed-a'), 1);
    assertEquals(writes.filter((w) => w.operation !== 'upsert').map((w) => w.filters), [
      [['topic_id', 'feed-a'], ['status', 'suggested']],
      [['topic_id', 'feed-a'], ['name', 'Christmas'], ['status', 'suggested']],
    ]);
    assertEquals(writes.find((w) => w.operation === 'upsert')?.options, { onConflict: 'topic_id,name', ignoreDuplicates: true });
    assertEquals(existing[1]?.status, status);
  });
}
