import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { resolveStoryThumbnail } from './storyThumbnail.ts';

const original = 'https://publisher.example/picture.jpg';
const proxy = `https://wsrv.nl/?url=${encodeURIComponent(original)}&w=320&output=jpg&q=75`;

Deno.test('missing or invalid pictures need no network request', async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; return new Response(); };
  for (const value of [null, '', ' ', 'not-a-url', 'javascript:alert(1)']) {
    assertEquals(await resolveStoryThumbnail(value, request), null);
  }
  assertEquals(calls, 0);
});

Deno.test('working proxy remains the preferred email picture', async () => {
  const request: typeof fetch = async () => new Response('picture', { headers: { 'content-type': 'image/jpeg' } });
  assertEquals(await resolveStoryThumbnail(original, request), proxy);
});

Deno.test('blocked proxy uses original only when original is a working image', async () => {
  const request: typeof fetch = async (url) => String(url) === proxy
    ? new Response('blocked', { status: 401 })
    : new Response('picture', { headers: { 'content-type': 'image/jpeg' } });
  assertEquals(await resolveStoryThumbnail(original, request), original);
});

Deno.test('missing original and proxy produce text-only fallback', async () => {
  const request: typeof fetch = async () => new Response('missing', { status: 404 });
  assertEquals(await resolveStoryThumbnail(original, request), null);
});

Deno.test('HTML errors returned with status 200 are not pictures', async () => {
  const request: typeof fetch = async () => new Response('error page', { headers: { 'content-type': 'text/html' } });
  assertEquals(await resolveStoryThumbnail(original, request), null);
});

Deno.test('network failure never stops a story reaching the email', async () => {
  const request: typeof fetch = async () => { throw new TypeError('Failed to fetch'); };
  assertEquals(await resolveStoryThumbnail(original, request), null);
});