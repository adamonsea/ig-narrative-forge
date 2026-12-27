// Runs the real Phase 3 tool handlers against a stand-in database that records every write.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolContext } from '@lovable.dev/mcp-js';

type Row = Record<string, unknown>;
const state = { level: 2, feed: null as Row | null, tables: {} as Record<string, Row[]>, writes: [] as { table?: string; rpc?: string; values?: Row; ids?: unknown }[], rpcs: [] as string[] };

vi.mock('@/lib/mcp/supabase', () => ({
  supabaseForUser: () => ({
    rpc: async (name: string) => {
      state.rpcs.push(name);
      if (name === 'mcp_studio_call') return { data: true, error: null };
      if (name === 'mcp_studio_write') return state.level < 2 ? { data: null, error: { message: 'To allow changes, disconnect Curatr and connect it again.' } } : { data: {}, error: null };
      if (name === 'mcp_studio_result') return { data: null, error: null };
      if (name === 'mcp_studio_usage') return state.feed ? { data: { days: 7, stories_written: 12, pictures_made: 9, picture_credits: 9, credits_used: 10, billing_exempt: true }, error: null } : { data: null, error: { code: '42501', message: 'no' } };
      state.writes.push({ rpc: name });
      return { data: null, error: null };
    },
    from: (table: string) => {
      let rows = table === 'topics' ? (state.feed ? [state.feed] : []) : [...(state.tables[table] ?? [])];
      let write: { table: string; values: Row; ids?: unknown } | null = null;
      const chain: Record<string, unknown> = {
        select: () => chain,
        update: (values: Row) => { write = { table, values }; state.writes.push(write); return chain; },
        eq: () => chain, neq: () => chain, or: () => chain, order: () => chain, limit: () => chain,
        in: (col: string, ids: string[]) => { if (write) write.ids = ids; else if (col === 'id') rows = rows.filter((r) => ids.includes(String(r['id']))); return chain; },
        single: async () => ({ data: rows[0] ?? null, error: rows[0] ? null : { message: 'none' } }),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (ok: (r: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: write ? [] : rows, error: null }).then(ok),
      };
      return chain;
    },
  }),
}));

import mcp from '@/lib/mcp';

const tools = (mcp as unknown as { tools: { name: string; handler: (args: Row, ctx: ToolContext) => Promise<{ content: { text: string }[]; structuredContent: Row }> }[] }).tools;
const run = (name: string, args: Row) => tools.find((t) => t.name === name)!.handler(args, ctx);
const ctx = { isAuthenticated: () => true, getClientId: () => 'client', getUserId: () => 'owner', getToken: () => 'token', progress: async () => {} } as unknown as ToolContext;
const FEED = '11111111-1111-4111-8111-111111111111';
const mine: Row = { id: FEED, name: 'Zztest Feed', slug: 'zztest-feed', created_by: 'owner', is_public: false, topic_type: 'keyword', keywords: ['design', 'crypto'], negative_keywords: ['football'], drip_feed_enabled: false };
const pool = (id: string, title: string): Row => ({ id, keyword_matches: ['design'], created_at: '2026-12-27T10:00:00Z', shared_article_content: { title, source_domain: 'example.com', published_at: null }, content_sources: { source_name: 'Example', canonical_domain: 'example.com' } });
const live = (id: string, title: string): Row => ({ id, title, publication_name: 'Example', published_at: '2026-12-27T11:00:00Z', created_at: '2026-12-27T11:00:00Z', topic_articles: { keyword_matches: [], content_sources: { source_name: 'Example', canonical_domain: 'example.com' } } });

const NEW_TOOLS: [string, Row][] = [
  ['get_stories', { feed_id: FEED, where: 'both', limit: 50 }],
  ['update_coverage', { feed_id: FEED, add_less: ['crypto'] }],
  ['update_coverage', { feed_id: FEED }],
  ['remove_stories', { feed_id: FEED, pool_ids: ['p1'] }],
  ['set_autopilot', { feed_id: FEED, autopilot: 'off' }],
  ['get_feed_usage', { feed_id: FEED, days: 7 }],
  ['archive_feed', { feed_id: FEED, confirm_name: 'Zztest Feed' }],
];

beforeEach(() => {
  state.level = 2; state.feed = { ...mine }; state.writes = []; state.rpcs = [];
  state.tables = {
    topic_articles: [pool('p1', 'Pool &quot;one&quot;'), pool('p2', 'Pool two')],
    stories: [live('s1', 'Live one'), live('s2', 'It&#039;s live')],
    topic_automation_settings: [{ automation_mode: 'holiday', auto_illustrate_in_holiday: true, auto_illustrate_enabled: true, scrape_frequency_hours: 12 }],
  };
});

describe('Studio Phase 3 tools', () => {
  it("refuses another owner's feed in every tool, changing nothing", async () => {
    state.feed = null; // the database returns no row for a feed the caller doesn't own
    for (const [name, args] of NEW_TOOLS) {
      await expect(run(name, args), name).rejects.toThrow(/not one you own|Couldn't/);
    }
    expect(state.writes).toEqual([]);
  });

  it('a level 1 connection can read but not write', async () => {
    state.level = 1;
    for (const [name, args] of NEW_TOOLS.filter(([n, a]) => !['get_stories', 'get_feed_usage'].includes(n) && Object.keys(a).length > 1)) {
      await expect(run(name, args), name).rejects.toThrow(/disconnect Curatr and connect it again/);
    }
    expect(state.writes).toEqual([]);
    state.rpcs = [];
    expect((await run('get_stories', { feed_id: FEED, where: 'both', limit: 50 })).structuredContent['stories']).toHaveLength(4);
    expect((await run('update_coverage', { feed_id: FEED })).structuredContent['before']).toEqual({ more: ['design', 'crypto'], less: ['football'] });
    expect((await run('get_feed_usage', { feed_id: FEED, days: 7 })).content[0]?.text).toMatch(/12 stories written, 9 pictures made/);
    expect(state.rpcs).not.toContain('mcp_studio_write');
  });

  it('get_stories names the id type and decodes titles', async () => {
    const out = await run('get_stories', { feed_id: FEED, where: 'both', limit: 50 });
    const stories = out.structuredContent['stories'] as Row[];
    expect(stories.map((s) => [s['id'], s['id_type'], s['list']])).toEqual([['p1', 'pool_id', 'pool'], ['p2', 'pool_id', 'pool'], ['s1', 'live_id', 'live'], ['s2', 'live_id', 'live']]);
    expect(stories[0]?.['title']).toBe('Pool "one"');
    expect(stories[3]?.['title']).toBe("It's live");
    expect(stories[0]?.['matched_terms']).toEqual(['design']);
  });

  it('a mixed list with one foreign id changes nothing and names it', async () => {
    await expect(run('remove_stories', { feed_id: FEED, pool_ids: ['p1', 'foreign'], live_ids: ['s1'] })).rejects.toThrow(/Nothing was removed.*foreign/);
    // A live id passed as a pool id is caught too.
    await expect(run('remove_stories', { feed_id: FEED, pool_ids: ['s1'] })).rejects.toThrow(/Nothing was removed.*s1/);
    expect(state.writes).toEqual([]);
  });

  it('removes live stories the Desk way, never back to the Story pool', async () => {
    const out = await run('remove_stories', { feed_id: FEED, pool_ids: ['p2'], live_ids: ['s1'] });
    expect(state.writes).toEqual([
      { table: 'stories', values: expect.objectContaining({ status: 'archived', is_published: false }), ids: ['s1'] },
      { table: 'topic_articles', values: expect.objectContaining({ processing_status: 'discarded' }), ids: ['p2'] },
    ]);
    expect(state.rpcs).not.toContain('return_story_to_review');
    expect(out.content[0]?.text).toMatch(/Live one/);
    expect(out.content[0]?.text).toMatch(/permanent/);
  });

  it('moves a term between lists, re-checks waiting stories and returns both lists', async () => {
    const out = await run('update_coverage', { feed_id: FEED, add_less: ['Crypto'], add_more: ['typography'] });
    expect(out.structuredContent['before']).toEqual({ more: ['design', 'crypto'], less: ['football'] });
    expect(out.structuredContent['after']).toEqual({ more: ['design', 'typography'], less: ['football', 'crypto'] });
    expect(state.writes[0]).toMatchObject({ table: 'topics', values: { keywords: ['design', 'typography'], negative_keywords: ['football', 'crypto'] } });
    expect(state.writes[1]).toEqual({ rpc: 'rescore_articles_for_topic' });
  });

  it('refuses a term that is not in the list, and an empty More of this on a keyword feed', async () => {
    await expect(run('update_coverage', { feed_id: FEED, remove_more: ['design', 'nope'] })).rejects.toThrow(/Nothing changed.*nope/);
    await expect(run('update_coverage', { feed_id: FEED, remove_more: ['design', 'crypto'] })).rejects.toThrow(/can't be empty/);
    await expect(run('update_coverage', { feed_id: FEED, add_more: ['x'], add_less: ['X'] })).rejects.toThrow(/one list/);
    expect(state.writes).toEqual([]);
  });

  it('never switches Autopilot on, and switches it off the app way', async () => {
    state.tables['topic_automation_settings'] = [{ automation_mode: 'auto_gather', auto_illustrate_in_holiday: true, scrape_frequency_hours: 12 }];
    const on = await run('set_autopilot', { feed_id: FEED, autopilot: 'on' });
    expect(state.writes).toEqual([]);
    expect(on.content[0]?.text).toMatch(/curatr\.pro\/dashboard\/topic\/zztest-feed\/settings\/autopilot/);
    state.tables['topic_automation_settings'] = [{ automation_mode: 'holiday', auto_illustrate_in_holiday: true, scrape_frequency_hours: 12 }];
    await run('set_autopilot', { feed_id: FEED, autopilot: 'off' });
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0]).toMatchObject({ table: 'topic_automation_settings', values: { automation_mode: 'auto_gather', auto_simplify_enabled: false, auto_illustrate_enabled: false } });
  });

  it('pictures off saves the Autopilot pictures setting; pace uses the app choices', async () => {
    await run('set_autopilot', { feed_id: FEED, pictures: 'off', pace: 'twice' });
    expect(state.writes[0]).toMatchObject({ table: 'topic_automation_settings', values: { auto_illustrate_in_holiday: false, auto_illustrate_enabled: false } });
    expect(state.writes[1]).toMatchObject({ table: 'topics', values: { drip_feed_enabled: true, drip_release_interval_hours: 8, drip_stories_per_release: 4 } });
    expect(state.writes.some((w) => w.values?.['automation_mode'] === 'holiday' || w.values?.['is_public'] !== undefined)).toBe(false);
  });

  it('archive refuses a wrong name and archives with a backup on the right one', async () => {
    await expect(run('archive_feed', { feed_id: FEED, confirm_name: 'zztest feed' })).rejects.toThrow(/name doesn't match/);
    expect(state.writes).toEqual([]);
    const out = await run('archive_feed', { feed_id: FEED, confirm_name: 'Zztest Feed' });
    expect(state.writes[0]).toEqual({ rpc: 'create_topic_backup' });
    expect(state.writes[1]).toMatchObject({ table: 'topics', values: { is_archived: true } });
    expect(out.content[0]?.text).toMatch(/backed up/);
  });

  it('usage says when the account is not charged and never shows money', async () => {
    const text = (await run('get_feed_usage', { feed_id: FEED, days: 7 })).content[0]?.text ?? '';
    expect(text).toMatch(/isn't charged/);
    expect(text).not.toMatch(/[$£€]|USD/);
  });
});
