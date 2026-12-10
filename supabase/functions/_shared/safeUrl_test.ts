import { assertEquals } from "https://deno.land/std@0.192.0/testing/asserts.ts";
import { isPublicHttpUrl, isPrivateIp } from "./safeUrl.ts";

Deno.test("private addresses are blocked", async () => {
  for (const u of ["http://localhost/", "http://127.0.0.1/", "http://10.1.2.3/", "http://172.16.0.1/", "http://172.31.9.9/",
    "http://192.168.1.1/", "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://metadata.google.internal/",
    "http://example.com:8080/", "ftp://example.com/"]) {
    assertEquals(await isPublicHttpUrl(u), false, u);
  }
});
Deno.test("public ip passes", () => {
  assertEquals(isPrivateIp("8.8.8.8"), false);
  assertEquals(isPrivateIp("172.32.0.1"), false);
});

import { fetchPublic as _fetchPublic } from './safeUrl.ts';

function stubFetch(map: Record<string, Response | (() => Response)>) {
  const real = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = ((input: string | URL | Request) => {
    const u = String(input instanceof Request ? input.url : input);
    seen.push(u);
    const r = map[u];
    if (!r) return Promise.reject(new Error('unexpected fetch ' + u));
    return Promise.resolve(typeof r === 'function' ? r() : r);
  }) as typeof fetch;
  return { seen, restore: () => { globalThis.fetch = real; } };
}
const redirect = (to: string) => () => new Response(null, { status: 302, headers: { location: to } });

Deno.test('redirect to the metadata address is refused and never fetched', async () => {
  const s = stubFetch({ 'http://93.184.215.14/a': redirect('http://169.254.169.254/latest/meta-data/') });
  try {
    let err = '';
    try { await _fetchPublic('http://93.184.215.14/a'); } catch (e) { err = (e as Error).message; }
    if (err !== 'that address is not allowed') throw new Error('expected refusal, got ' + err);
    if (s.seen.some((u) => u.includes('169.254'))) throw new Error('metadata address was fetched');
  } finally { s.restore(); }
});

Deno.test('redirect to a private address is refused', async () => {
  const s = stubFetch({ 'http://93.184.215.14/b': redirect('http://10.0.0.5/admin') });
  try {
    let err = '';
    try { await _fetchPublic('http://93.184.215.14/b'); } catch (e) { err = (e as Error).message; }
    if (err !== 'that address is not allowed') throw new Error('expected refusal, got ' + err);
  } finally { s.restore(); }
});

Deno.test('redirect loops stop at the hop cap', async () => {
  const s = stubFetch({ 'http://93.184.215.14/c': redirect('http://93.184.215.14/c') });
  try {
    let err = '';
    try { await _fetchPublic('http://93.184.215.14/c', {}, 3); } catch (e) { err = (e as Error).message; }
    if (err !== 'too many redirects') throw new Error('expected cap, got ' + err);
    if (s.seen.length !== 4) throw new Error('expected 4 fetches, got ' + s.seen.length);
  } finally { s.restore(); }
});

Deno.test('a public redirect is followed to the article', async () => {
  const s = stubFetch({
    'http://93.184.215.14/d': redirect('/story'),
    'http://93.184.215.14/story': () => new Response('<html>ok</html>', { status: 200 }),
  });
  try {
    const res = await _fetchPublic('http://93.184.215.14/d');
    if ((await res.text()) !== '<html>ok</html>') throw new Error('article not returned');
  } finally { s.restore(); }
});
