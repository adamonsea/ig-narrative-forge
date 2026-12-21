import { describe, expect, it } from 'vitest';
import { checkLine, CHECK_STALE_MS } from '@/lib/sourceCheck';
import { stripTracking } from '@/lib/cleanUrl';
import { writingState } from '@/lib/writingProgress';

const now = Date.parse('2026-12-21T14:00:00Z');
const at = new Date(now - 60_000).toISOString();

describe('first source check line', () => {
  it('shows checking, then stops if the check was interrupted', () => {
    expect(checkLine({ state: 'checking', at }, null, now)?.text).toBe('Checking this source…');
    expect(checkLine({ state: 'checking', at: new Date(now - CHECK_STALE_MS - 1000).toISOString() }, null, now)).toBeNull();
  });
  it('reads fine, premium, or cannot be read', () => {
    expect(checkLine({ state: 'done', at, outcome: 'connected', method: 'rss' }, null, now)?.text).toBe('Reads fine');
    expect(checkLine({ state: 'done', at, outcome: 'connected', firecrawlUsed: true }, null, now)?.text).toBe('Premium reading');
    expect(checkLine({ state: 'done', at, outcome: 'connected' }, { method: 'sitemap+ai-extract', aiPages: 4 }, now)?.text).toBe('Premium reading');
    expect(checkLine({ state: 'done', at, outcome: 'unreadable', firecrawlUsed: true }, null, now)).toEqual({ state: 'unreadable', text: "We can't read this site", reason: 'This site blocks automatic reading.' });
  });
  it('believes a failed first gather over a hopeful check', () => {
    expect(checkLine({ state: 'done', at, outcome: 'partial', method: 'firecrawl', firecrawlUsed: true }, { method: 'none', error: 'all_methods_failed' }, now)?.state).toBe('unreadable');
  });
  it('disappears after the first day', () => {
    expect(checkLine({ state: 'done', at: new Date(now - 25 * 3_600_000).toISOString(), outcome: 'connected' }, null, now)).toBeNull();
  });
});

describe('tracking codes', () => {
  it('removes tracking codes and keeps the real link', () => {
    expect(stripTracking('https://mbi.mastercardservices.com/?utm_source=mastercardwebsite&utm_medium=loginbanner&utm_campaign=insights_reports&utm_id=mbi&utm_term=global')).toBe('https://mbi.mastercardservices.com/');
    expect(stripTracking('https://example.com/reports?topic=ai&utm_source=chatgpt.com&page=2#latest')).toBe('https://example.com/reports?topic=ai&page=2#latest');
    expect(stripTracking('https://example.com/feed?format=rss')).toBe('https://example.com/feed?format=rss');
    expect(stripTracking(' example.com/news ')).toBe('example.com/news');
  });
});

describe('writing progress', () => {
  it('names each state and notes long pieces', () => {
    expect(writingState({ status: 'pending' }).label).toBe('Waiting to be written');
    expect(writingState({ status: 'processing', word_count: 4182 })).toEqual({ state: 'writing', label: 'Writing', note: 'Long reports take a little longer' });
    expect(writingState({ status: 'pending', word_count: 400 }).note).toBeUndefined();
  });
  it('never shows the raw error', () => {
    expect(writingState({ status: 'pending', error_message: 'Edge Function returned a non-2xx status code' })).toEqual({ state: 'failed', label: "Couldn't write this story yet." });
  });
});
