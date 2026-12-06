/** An unavailable picture must never become a broken image in a briefing. */
export async function resolveStoryThumbnail(
  original: string | null,
  request: typeof fetch = fetch,
): Promise<string | null> {
  if (!original?.trim()) return null;
  try {
    const url = new URL(original);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  } catch {
    return null;
  }

  const proxy = `https://wsrv.nl/?url=${encodeURIComponent(original)}&w=320&output=jpg&q=75`;
  for (const candidate of [proxy, original]) {
    try {
      const response = await request(candidate, { signal: AbortSignal.timeout(6000) });
      const available = response.ok && (response.headers.get('content-type') || '').startsWith('image/');
      await response.body?.cancel();
      if (available) return candidate;
    } catch {
      // Try the original, then let the template render a text-only story.
    }
  }
  return null;
}