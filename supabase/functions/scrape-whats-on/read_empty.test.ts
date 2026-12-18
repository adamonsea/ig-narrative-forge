import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { readWhatsOn } from './read.ts';

async function withPage(url: string, text: string, type = 'text/html', status = 200) {
  const original = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(new Response(text, { status, headers: { 'content-type': type } }))) as typeof fetch;
  try { return await readWhatsOn(url); } finally { globalThis.fetch = original; }
}

Deno.test('a readable empty calendar is not a read failure', async () => {
  const result = await withPage('https://quiet-calendar.example/events.ics', 'BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR', 'text/calendar');
  assertEquals(result.events, []);
  assertEquals(result.error, undefined);
  assertEquals(result.method, 'ical');
});

Deno.test('a short readable page with no dates is not a read failure', async () => {
  const result = await withPage('https://quiet-page.example/events', '<html><body>No events this week</body></html>');
  assertEquals(result.events, []);
  assertEquals(result.error, undefined);
});

Deno.test('a page error is not mistaken for an empty calendar', async () => {
  const result = await withPage('https://missing-page.example/events', 'Not found', 'text/html', 404);
  assertEquals(result.events, []);
  assertEquals(Boolean(result.error), true);
});

Deno.test('an unavailable text reader is not mistaken for an empty calendar', async () => {
  const key = Deno.env.get('LOVABLE_API_KEY');
  Deno.env.delete('LOVABLE_API_KEY');
  try {
    const result = await withPage('https://text-reader.example/events', `<html><body>${'Venue calendar information. '.repeat(10)}</body></html>`);
    assertEquals(result.events, []);
    assertEquals(result.error, 'Our reader failed. Nothing is wrong with this page.');
  } finally {
    if (key !== undefined) Deno.env.set('LOVABLE_API_KEY', key);
  }
});