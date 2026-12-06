import { describe, expect, it } from 'bun:test';
import { sourceAttempts } from './sourceRecovery';

describe('source recovery history', () => {
  it('lists only methods actually attempted', () => {
    expect(sourceAttempts({ tried: ['https://example.com', 'https://example.com/feed/'] })).toEqual([
      'Opened the source link',
      'Looked for an RSS or Atom feed',
    ]);
  });

  it('includes sitemap and alternate-reader attempts', () => {
    expect(sourceAttempts({ tried: ['https://example.com', 'https://example.com/sitemap.xml', 'firecrawl'], firecrawlUsed: true })).toEqual([
      'Opened the source link',
      'Checked the sitemap',
      'Tried another web reader',
    ]);
  });

  it('does not claim the alternate reader ran when its budget stopped it', () => {
    expect(sourceAttempts({ tried: ['https://example.com', 'firecrawl'], firecrawlUsed: false })).toEqual(['Opened the source link']);
  });

  it('uses the recorded result for older attempts without a method list', () => {
    expect(sourceAttempts({ method: 'rss', firecrawlUsed: true })).toEqual([
      'Opened the source link',
      'Looked for an RSS or Atom feed',
      'Tried another web reader',
    ]);
  });

  it('stays honest when an older attempt has no detail', () => {
    expect(sourceAttempts({})).toEqual(['Ran the usual source checks']);
  });
});
