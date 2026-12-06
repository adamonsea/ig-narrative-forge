import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { eventHeadline, withEventHeadlines } from './eventTitle.ts';

Deno.test('all-capital names and titled works use title capitalisation', () => {
  assertEquals(eventHeadline('ANDRE RIEU – LET IT SNOW'), 'Andre Rieu – Let It Snow');
  assertEquals(eventHeadline('CHRISTMAS AT THE TOWNER'), 'Christmas at the Towner');
  assertEquals(eventHeadline('  THE NUTCRACKER: LIVE  '), 'The Nutcracker: Live');
  assertEquals(eventHeadline('ÉTÉ À LISBONNE'), 'Été à Lisbonne');
});

Deno.test('connecting words stay lowercase inside all-capital event names', () => {
  assertEquals(eventHeadline('AN EVENING OF MUSIC AND SONG'), 'An Evening of Music and Song');
  assertEquals(eventHeadline('FADO NA MOURARIA'), 'Fado na Mouraria');
});

Deno.test('mixed-case proper nouns and acronyms are preserved', () => {
  assertEquals(eventHeadline('The Nutcracker'), 'The Nutcracker');
  assertEquals(eventHeadline('BBC Sussex at the Towner'), 'BBC Sussex at the Towner');
  assertEquals(eventHeadline('fado na Mouraria'), 'Fado na Mouraria');
});

Deno.test('existing rows are normalised without changing their other facts', () => {
  assertEquals(withEventHeadlines([{ id: 'e1', title: 'WINTER MARKET', start_date: '2026-12-12' }]), [
    { id: 'e1', title: 'Winter Market', start_date: '2026-12-12' },
  ]);
});
