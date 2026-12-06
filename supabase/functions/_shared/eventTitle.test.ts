import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { eventHeadline, withEventHeadlines } from './eventTitle.ts';

Deno.test('all-capital event names become sentence case', () => {
  assertEquals(eventHeadline('CHRISTMAS AT THE TOWNER'), 'Christmas at the towner');
  assertEquals(eventHeadline('  THE NUTCRACKER: LIVE  '), 'The nutcracker: live');
  assertEquals(eventHeadline('ÉTÉ À LISBONNE'), 'Été à lisbonne');
});

Deno.test('mixed-case proper nouns and acronyms are preserved', () => {
  assertEquals(eventHeadline('The Nutcracker'), 'The Nutcracker');
  assertEquals(eventHeadline('BBC Sussex at the Towner'), 'BBC Sussex at the Towner');
  assertEquals(eventHeadline('fado na Mouraria'), 'Fado na Mouraria');
});

Deno.test('existing rows are normalised without changing their other facts', () => {
  assertEquals(withEventHeadlines([{ id: 'e1', title: 'WINTER MARKET', start_date: '2026-12-12' }]), [
    { id: 'e1', title: 'Winter market', start_date: '2026-12-12' },
  ]);
});
