import { assertEquals } from 'https://deno.land/std@0.192.0/testing/asserts.ts';
import { isQuietRssRead } from './rssReadStatus.ts';
const now = Date.parse('2026-12-06T11:35:00Z');
Deno.test('SIBA 19 November story is quiet at the seven-day limit on 6 December', () => {
  assertEquals(isQuietRssRead(['Thu, 19 Nov 2026 10:40:57 +0000'], [], now, 7), true);
});
Deno.test('a fresh item anywhere in the feed prevents the quiet shortcut', () => {
  assertEquals(isQuietRssRead([...Array(20).fill('2026-11-19'), '2026-12-05'], [], now, 7), false);
});
Deno.test('empty feed is not proof of age filtering', () => assertEquals(isQuietRssRead([], [], now, 7), false));
Deno.test('undated and malformed items are not silently classified as old', () => {
  assertEquals(isQuietRssRead([''], [], now, 7), false);
  assertEquals(isQuietRssRead(['bad date'], [], now, 7), false);
});
Deno.test('real extraction errors remain failures', () => assertEquals(isQuietRssRead(['2026-11-19'], ['RSS item error'], now, 7), false));
Deno.test('source age allowance is preserved', () => assertEquals(isQuietRssRead(['2026-11-19'], [], now, 30), false));