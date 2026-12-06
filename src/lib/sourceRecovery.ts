export interface SourceAttempt {
  tried?: readonly string[] | null | undefined;
  method?: string | null | undefined;
  firecrawlUsed?: boolean | null | undefined;
}

/** Plain, factual labels for the bounded source-reading ladder. */
export function sourceAttempts({ tried = [], method, firecrawlUsed }: SourceAttempt): string[] {
  const reads = (tried ?? []).filter((item) => item !== 'firecrawl');
  const labels: string[] = [];
  if (reads.length > 0 || method) labels.push('Opened the source link');
  if (method === 'rss' || reads.some((item) => /(?:feed|rss|atom)(?:[/.?_-]|$)/i.test(item))) {
    labels.push('Looked for an RSS or Atom feed');
  }
  if (method === 'sitemap' || reads.some((item) => /sitemap/i.test(item))) {
    labels.push('Checked the sitemap');
  }
  if (method === 'html' || method === 'jsonld' || reads.some((item) => /\/(?:news|blog|press|magazine)(?:\/|$)/i.test(item))) {
    labels.push('Looked for a readable news page');
  }
  if (firecrawlUsed) labels.push('Tried another web reader');
  return labels.length > 0 ? labels.slice(0, 4) : ['Ran the usual source checks'];
}
