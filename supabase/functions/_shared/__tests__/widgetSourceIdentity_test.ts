import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { widgetSourceKey, widgetSourceList } from '../widgetSourceIdentity.ts';

Deno.test('existing Chamber embed features Reporter, not News, without changing its code', () => {
  const selected = widgetSourceList('theargus.co.uk,eastbourne.news', true);
  assertEquals(selected, ['theargus.co.uk', 'eastbournereporter.co.uk']);
  assertEquals(selected.includes(widgetSourceKey('eastbourne.news')!), false);
  assertEquals(selected.includes(widgetSourceKey('eastbournereporter.co.uk')!), true);
});

Deno.test('Argus featured selection stays unchanged', () => {
  assertEquals(widgetSourceList('theargus.co.uk', true), ['theargus.co.uk']);
  assertEquals(widgetSourceKey('theargus.co.uk'), 'theargus.co.uk');
});

Deno.test('ordinary source filters keep News and Reporter separate', () => {
  assertEquals(widgetSourceList('eastbourne.news,eastbournereporter.co.uk'),
    ['eastbourne.news', 'eastbournereporter.co.uk']);
  assertEquals(widgetSourceKey(' Eastbourne.News '), 'eastbourne.news');
  assertEquals(widgetSourceKey(null), null);
});

Deno.test('explicit Reporter featured selections work alongside older embeds', () => {
  assertEquals(widgetSourceList('eastbournereporter.co.uk', true), ['eastbournereporter.co.uk']);
});