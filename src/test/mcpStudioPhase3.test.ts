import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { changeCoverage } from '@/lib/termLists';
import { autopilotFields, autopilotPictureFields, discardPoolArticles, removeLiveStories, archiveFeed, saveCoverage } from '@/lib/feedSetup/refine';
import { decodeEntities, missingIds } from '@/lib/mcp/text';
import { grantAllowsWrites } from '@/lib/mcp/allowance';
import { automaticPictureBlock } from '../../supabase/functions/_shared/illustration-gate.ts';
import mcp from '@/lib/mcp';

/** Records every table write and rpc a shared save makes. */
function recorder() {
  const calls: { table?: string; rpc?: string; values?: Record<string, unknown>; filters: [string, string, unknown][] }[] = [];
  const db = {
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => {
        const call = { table, values, filters: [] as [string, string, unknown][] };
        calls.push(call);
        const chain = {
          eq: (col: string, v: unknown) => { call.filters.push(['eq', col, v]); return chain; },
          in: (col: string, v: unknown) => { call.filters.push(['in', col, v]); return chain; },
          then: (ok: (r: { error: null }) => unknown) => Promise.resolve({ error: null }).then(ok),
        };
        return chain;
      },
    }),
    rpc: vi.fn(async (name: string) => { calls.push({ rpc: name, filters: [] }); return { error: null }; }),
  } as unknown as SupabaseClient;
  return { db, calls };
}

describe('Studio Phase 3: refining a feed', () => {
  it('moves a term between lists and never keeps it in both', () => {
    const after = changeCoverage({ more: ['Design', 'crypto'], less: ['football'] }, { addLess: ['Crypto '], addMore: ['football'] });
    expect(after.more).toEqual(['Design', 'football']);
    expect(after.less).toEqual(['crypto']);
  });
  it('normalises and dedupes added terms, and removes every spelling', () => {
    const after = changeCoverage({ more: ['Design', 'design '], less: [] }, { addMore: ['  Type   Design ', 'type design'], removeMore: ['DESIGN'] });
    expect(after.more).toEqual(['type design']);
  });
  it('changes nothing when nothing is asked', () => {
    expect(changeCoverage({ more: ['a'], less: ['b'] }, {})).toEqual({ more: ['a'], less: ['b'] });
  });
  it('a mixed list with one foreign id is caught before any write', () => {
    expect(missingIds(['a', 'b', 'c'], ['a', 'c'])).toEqual(['b']);
    expect(missingIds(['a'], ['a'])).toEqual([]);
  });
  it('live removal archives the story and never returns it to the Story pool', async () => {
    const { db, calls } = recorder();
    await removeLiveStories(db, ['s1', 's2']);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.table).toBe('stories');
    expect(calls[0]?.values).toMatchObject({ status: 'archived', is_published: false });
    expect(calls[0]?.filters).toEqual([['in', 'id', ['s1', 's2']]]);
    expect(calls.some((c) => c.rpc === 'return_story_to_review' || c.table === 'topic_articles')).toBe(false);
  });
  it('pool deletion discards, scoped to the feed when one is given', async () => {
    const { db, calls } = recorder();
    await discardPoolArticles(db, ['a1'], 'feed');
    expect(calls[0]?.table).toBe('topic_articles');
    expect(calls[0]?.values?.['processing_status']).toBe('discarded');
    expect(calls[0]?.filters).toEqual([['in', 'id', ['a1']], ['eq', 'topic_id', 'feed']]);
  });
  it('pictures off blocks a paid picture on an Autopilot feed', () => {
    const live = { status: 'published', is_published: true, cover_illustration_url: null };
    const off = { automation_mode: 'holiday', ...autopilotPictureFields('holiday', false) };
    expect(off.auto_illustrate_enabled).toBe(false);
    expect(automaticPictureBlock(live, off)).toBe('autopilot_pictures_off');
    expect(automaticPictureBlock(live, { automation_mode: 'holiday', ...autopilotPictureFields('holiday', true) })).toBeNull();
  });
  it('Autopilot off holds stories for the owner and makes no pictures', () => {
    expect(autopilotFields(false, { pictures: true, frequencyHours: 12 })).toMatchObject({ automation_mode: 'auto_gather', auto_simplify_enabled: false, auto_illustrate_enabled: false });
    expect(autopilotFields(true, { pictures: false, frequencyHours: 12 })).toMatchObject({ automation_mode: 'holiday', auto_simplify_enabled: true, auto_illustrate_enabled: false });
  });
  it('archive backs up first, then archives', async () => {
    const { db, calls } = recorder();
    await archiveFeed(db, 'feed');
    expect(calls[0]?.rpc).toBe('create_topic_backup');
    expect(calls[1]?.values).toMatchObject({ is_archived: true, deletion_protected: false });
    expect(calls[1]?.filters).toEqual([['eq', 'id', 'feed']]);
  });
  it('coverage saves only the lists passed', async () => {
    const { db, calls } = recorder();
    await saveCoverage(db, 'feed', { keywords: ['a'] });
    expect(Object.keys(calls[0]?.values ?? {}).sort()).toEqual(['keywords', 'updated_at']);
  });
  it('decodes entities in titles', () => {
    expect(decodeEntities('&quot;It&#039;s time&quot; &amp; more &#x2014; now')).toBe('"It\'s time" & more — now');
    expect(decodeEntities('Q&amp;amp;A')).toBe('Q&A');
    expect(decodeEntities(null)).toBe('');
  });
  it('a level 1 connection cannot write', () => { expect(grantAllowsWrites(1)).toBe(false); });
});

describe('Studio Phase 3: the server', () => {
  const tools = (mcp as unknown as { tools: { name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }; description: string }[]; version: string; instructions: string }).tools;
  const byName = (n: string) => tools.find((t) => t.name === n);
  it('lists the six new tools at version 0.3.0', () => {
    for (const n of ['get_stories', 'update_coverage', 'remove_stories', 'set_autopilot', 'get_feed_usage', 'archive_feed']) expect(byName(n), n).toBeTruthy();
    expect((mcp as unknown as { version: string }).version).toBe('0.3.0');
  });
  it('has no publish tool', () => { expect(tools.some((t) => /publish/i.test(t.name))).toBe(false); });
  it('marks reads and destructive writes', () => {
    expect(byName('get_stories')?.annotations?.readOnlyHint).toBe(true);
    expect(byName('get_feed_usage')?.annotations?.readOnlyHint).toBe(true);
    expect(byName('remove_stories')?.annotations?.destructiveHint).toBe(true);
    expect(byName('archive_feed')?.annotations?.destructiveHint).toBe(true);
    expect(byName('remove_stories')?.description).toMatch(/show the owner the titles/i);
  });
  it('keeps customer wording plain', () => {
    const words = [(mcp as unknown as { instructions: string }).instructions, ...tools.map((t) => t.description)].join(' ');
    expect(words).not.toMatch(/AI-powered|AI-written|rewrit|generat|agentic/i);
  });
});
