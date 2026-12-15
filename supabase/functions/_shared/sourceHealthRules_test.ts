import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { stoppedAfterChange, brokenKind, chunk, feedTemperature, judgeEventSource, judgeSource, medianGapDays, newAlertKeys } from './sourceHealthRules.ts';

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 5, 9);
const daysAgo = (d: number) => now - d * DAY;

Deno.test('median gap uses distinct arrival days', () => {
  assertEquals(medianGapDays([daysAgo(1), daysAgo(1.1), daysAgo(3), daysAgo(5)]), 2);
});

Deno.test('arriving on rhythm is healthy even with an old error', () => {
  const v = judgeSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(1), daysAgo(2), daysAgo(3)], error: 'TypeError: x', errorAt: daysAgo(1.5) });
  assertEquals(v.state, 'healthy');
});

Deno.test('silent past twice its gap with no error is quiet', () => {
  const v = judgeSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(10), daysAgo(11), daysAgo(12)], error: null, errorAt: null });
  assertEquals(v.state, 'quiet');
});

Deno.test('weekly source silent 8 days stays healthy', () => {
  const v = judgeSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(8), daysAgo(15), daysAgo(22)], error: null, errorAt: null });
  assertEquals(v.state, 'healthy');
});

Deno.test('recent block after last arrival is a broken site problem', () => {
  const v = judgeSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(9)], error: '403 Forbidden', errorAt: daysAgo(1) });
  assertEquals([v.state, v.broken_kind], ['broken', 'site']);
});

Deno.test('Invalid URL from our seen-URL check is a Curatr bug', () => {
  assertEquals(brokenKind('Failed to check seen URLs: TypeError: Invalid URL https://x/rest/v1/scraped_urls_history?url=in.(...)'), 'curatr');
  assertEquals(brokenKind('Every method failed (tried: direct, firecrawl)'), 'site');
});

Deno.test('new source with nothing yet is healthy', () => {
  assertEquals(judgeSource({ now, createdAt: daysAgo(2), arrivals: [], error: null, errorAt: null }).state, 'healthy');
});

Deno.test('event source with upcoming inventory is healthy without new arrivals', () => {
  const v = judgeEventSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(20)], error: null, errorAt: null }, 19);
  assertEquals([v.state, v.broken_kind], ['healthy', null]);
});

Deno.test('one failed event check is not broken; three in a row are, or two with nothing upcoming', () => {
  const sig = { now, createdAt: daysAgo(90), arrivals: [daysAgo(1)], error: 'HTTP 403', errorAt: daysAgo(0.1) };
  assertEquals(judgeEventSource(sig, 19, 1).state, 'healthy');
  assertEquals(judgeEventSource(sig, 19, 2).state, 'healthy');
  assertEquals([judgeEventSource(sig, 19, 3).state, judgeEventSource(sig, 19, 3).broken_kind], ['broken', 'site']);
  assertEquals(judgeEventSource(sig, 0, 1).state !== 'broken', true);
  assertEquals(judgeEventSource(sig, 0, 2).state, 'broken');
});

Deno.test('event source with no error and no upcoming inventory is quiet, not broken', () => {
  const v = judgeEventSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(20)], error: null, errorAt: null }, 0);
  assertEquals([v.state, v.broken_kind], ['quiet', null]);
});

Deno.test('feed below half its normal week is flagged', () => {
  const prior = Array.from({ length: 60 }, (_, i) => daysAgo(8 + i / 2)); // 2/day before this week
  const t = feedTemperature(now, [...prior, daysAgo(1), daysAgo(2)]);
  assertEquals([t.arrived_7d, t.normal_7d, t.below_normal], [2, 13.8, true]);
  assertEquals(feedTemperature(now, [daysAgo(20)]).below_normal, false);
});

Deno.test('only items not emailed before alert', () => {
  assertEquals(newAlertKeys(['a', 'b'], new Set(['a'])), ['b']);
});

Deno.test('seen-URL lookups are chunked', () => {
  const urls = Array.from({ length: 450 }, (_, i) => `https://example.com/very/long/path/${i}`);
  const parts = chunk(urls, 100);
  assertEquals(parts.length, 5);
  assertEquals(parts.flat().length, 450);
});

Deno.test('normal source silent 2+ days after a gather change is a Curatr bug, not quiet', () => {
  const change = daysAgo(3);
  const v = judgeSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(3.2), daysAgo(4), daysAgo(5), daysAgo(6)], error: null, errorAt: null, codeChanges: [change] });
  assertEquals([v.state, v.broken_kind], ['broken', 'curatr']);
});

Deno.test('a change under 2 days ago, or arrivals after it, never flags', () => {
  const arrivals = [daysAgo(3.2), daysAgo(4), daysAgo(5), daysAgo(6)];
  assertEquals(stoppedAfterChange(now, arrivals, [daysAgo(1.5)]), null);
  assertEquals(stoppedAfterChange(now, [daysAgo(2.5), ...arrivals], [daysAgo(3)]), null);
});

Deno.test('a source already quiet before the change stays quiet', () => {
  const v = judgeSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(12), daysAgo(13), daysAgo(14)], error: null, errorAt: null, codeChanges: [daysAgo(3)] });
  assertEquals(v.state, 'quiet');
});

Deno.test('one setup batch is not a rhythm, so silence after a change stays quiet', () => {
  const batch = [daysAgo(6), daysAgo(6.001), daysAgo(6.002), daysAgo(6.003)];
  assertEquals(stoppedAfterChange(now, batch, [daysAgo(3)]), null);
  assertEquals(judgeSource({ now, createdAt: daysAgo(8), arrivals: batch, error: null, errorAt: null, codeChanges: [daysAgo(3)] }).state, 'quiet');
});

Deno.test('a flagged stop names timing, never a cause', () => {
  const v = judgeSource({ now, createdAt: daysAgo(90), arrivals: [daysAgo(3.2), daysAgo(4), daysAgo(5), daysAgo(6)], error: null, errorAt: null, codeChanges: [daysAgo(3)] });
  assertEquals(v.detail.startsWith('Went quiet after a gather change'), true);
  assertEquals(/bug/i.test(v.detail), false);
});
