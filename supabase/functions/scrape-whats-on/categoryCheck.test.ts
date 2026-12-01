import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { allowedCategories, readAnswers } from './categoryCheck.ts';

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

import { clusterName, pickClusterSuggestions, subjectWords } from '../_shared/taxonomy.ts';
Deno.test('3+ events sharing a tag make a suggestion, biggest first', () => {
  const ev = [['christmas'], ['christmas', 'family'], ['xmas'], ['family'], ['family'], ['family'], ['comedy']].map((tags) => ({ tags }));
  assertEquals(pickClusterSuggestions(ev, [], new Set()), [{ tag: 'family', count: 4 }, { tag: 'christmas', count: 3 }]);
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
