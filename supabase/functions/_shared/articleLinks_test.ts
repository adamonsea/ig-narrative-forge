import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { isNonArticleSitemapUrl, looksLikeArticlePath, looksUndecoded } from './articleLinks.ts';

Deno.test('dated, underscored and numbered story links count as stories', () => {
  for (const p of [
    '/news/2026/12/a_new_route_on_nigerias_tallest_wall-74249',
    '/news/2026/12/janja_garnbret_vs_bibliographie_9b+-74245',
    '/articles/features/experienced_mountaineers-17131',
    '/news/press/kendal_top_picks-17091',
  ]) assertEquals(looksLikeArticlePath(p), true, p);
});

Deno.test('links that already counted still count', () => {
  for (const p of ['/news/pier-reopens-after-fire/', '/eastbourne-pier-reopens-after-fire/', '/story/a-long-enough-slug'])
    assertEquals(looksLikeArticlePath(p), true, p);
});

Deno.test('sections, boards, adverts and tools are not stories', () => {
  for (const p of [
    '/news/', '/news/press/', '/articles/destinations/', '/news/weekly.php', '/gear/news/',
    '/forums/rock_talk/pro_climbing_league-795062',
    '/news/job_finder/head_of_ops__owner-operator-in-training__underfloor_insulation-17149',
    '/user/profile.php', '/logbook/crags/stanage_popular-104',
  ]) assertEquals(looksLikeArticlePath(p), false, p);
});

Deno.test('forum threads are left out of site-map discovery', () => {
  assertEquals(isNonArticleSitemapUrl('https://example.com/forums/rock_talk/a_thread-1'), true);
  assertEquals(isNonArticleSitemapUrl('https://example.com/news/2026/12/a_story-2'), false);
});

Deno.test('compressed bytes are not mistaken for a page', () => {
  assertEquals(looksUndecoded('(\uFFFD/\uFFFD X\uFFFDR\uFFFD\uFFFD\uFFFD\uFFFDG0g\uFFFD\uFFFD\uFFFD'.repeat(10)), true);
  assertEquals(looksUndecoded('<!DOCTYPE html><html lang="en"><head><title>Café – news</title>'), false);
});
