import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const A = 'user-a';
const B = 'user-b';
const env: Record<string, string> = { SUPABASE_URL: 'https://example.invalid', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'system-key' };

type Row = Record<string, unknown>;
function service(rows: Record<string, Row[]> = {}) {
  const operations: string[] = [];
  const db = {
    operations,
    auth: { getUser: async (token: string) => ({ data: { user: [A, B, 'admin'].includes(token) ? { id: token } : null }, error: null }) },
    rpc: async (_name: string, args?: Row) => ({ data: args?.['p_secret'] === 'verified-job-secret', error: null }),
    from(table: string) {
      operations.push(`from:${table}`);
      let values = rows[table] ?? [];
      const query: any = {
        select() { return query; },
        eq(key: string, value: unknown) { values = values.filter(row => row[key] === value); return query; },
        in(key: string, ids: unknown[]) { values = values.filter(row => ids.includes(row[key])); return query; },
        lt() { return query; }, or() { return query; }, limit() { return query; },
        update() { operations.push(`update:${table}`); return query; },
        delete() { operations.push(`delete:${table}`); return query; },
        insert() { operations.push(`insert:${table}`); return query; },
        maybeSingle: async () => ({ data: values[0] ?? null, error: null }),
        single: async () => ({ data: values[0] ?? null, error: values.length ? null : new Error('not found') }),
        then(resolve: (result: unknown) => void) { resolve({ data: values, error: null }); },
      };
      return query;
    },
  };
  return db;
}
function load(path: string, imports: Record<string, unknown>) {
  const source = readFileSync(path, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: Record<string, any> = {};
  new Function('require', 'exports', 'Deno', 'console', js)((id: string) => {
    if (!(id in imports)) throw new Error(`Missing test import ${id}`);
    return imports[id];
  }, exports, { env: { get: (key: string) => env[key] } }, { log() {}, warn() {}, error() {} });
  return exports;
}
function setup() {
  const db = service({
    topics: [{ id: 'feed-a', created_by: A }, { id: 'feed-b', created_by: B }],
    articles: [{ id: 'article-a', topic_id: 'feed-a' }, { id: 'article-b', topic_id: 'feed-b' }],
    // Deliberate ID collision: legacy IDs must not resolve via topic_articles.
    topic_articles: [{ id: 'item-a', topic_id: 'feed-a' }, { id: 'article-b', topic_id: 'feed-a' }],
    stories: [{ id: 'story-a', article_id: 'article-a' }, { id: 'story-b', article_id: 'article-b' }],
    user_roles: [{ user_id: 'admin', role: 'admin' }],
  });
  const auth = load('supabase/functions/_shared/auth.ts', { 'https://esm.sh/@supabase/supabase-js@2': { createClient: () => db } });
  let handler!: (req: Request) => Promise<Response>;
  load('supabase/functions/reset-stuck-processing/index.ts', {
    'https://deno.land/x/xhr@0.1.0/mod.ts': {},
    'https://deno.land/std@0.192.0/http/server.ts': { serve: (fn: typeof handler) => { handler = fn; } },
    'https://esm.sh/@supabase/supabase-js@2.7.1': { createClient: () => db },
    '../_shared/auth.ts': auth,
  });
  const writing = load('supabase/functions/enhanced-content-generator/ownership.ts', { '../_shared/auth.ts': auth });
  let writingHandler!: typeof handler;
  const writerImports: Record<string, unknown> = {};
  const writerSource = readFileSync('supabase/functions/enhanced-content-generator/index.ts', 'utf8');
  for (const match of writerSource.matchAll(/from ['"]([^'"]+)['"]/g)) {
    if (match[1]) writerImports[match[1]] = {};
  }
  writerImports['../_shared/auth.ts'] = auth;
  writerImports['./ownership.ts'] = writing;
  writerImports['https://esm.sh/@supabase/supabase-js@2'] = { createClient: () => db };
  writerImports['https://deno.land/std@0.192.0/http/server.ts'] = { serve: (fn: typeof handler) => { writingHandler = fn; } };
  load('supabase/functions/enhanced-content-generator/index.ts', writerImports);
  const request = (body: Row, token = A, headers: Record<string, string> = {}) => new Request('https://example.invalid', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, ...headers }, body: JSON.stringify(body),
  });
  return { db, auth, writing, writingHandler, handler, request };
}

describe('Reset action ownership, using the real handler and shared guards', () => {
  it.each([
    { action: 'clear_stuck_queue', storyId: 'story-a' },
    { action: 'reset_stuck_processing', storyId: 'story-a' },
    { storyId: 'story-a' },
    { action: 'clear_stuck_queue', jobId: 'job-a' },
    { action: 'get_stuck_items', storyId: 'story-a' },
  ])('refuses user A reaching user B through %j before any cross-feed query', async body => {
    const { db, handler, request } = setup();
    expect((await handler(request(body))).status).toBe(403);
    expect(db.operations).not.toContain('from:stories');
    expect(db.operations).not.toContain('from:content_generation_queue');
  });
  it('refuses resetting the second user’s story', async () => {
    const { db, handler, request } = setup();
    expect((await handler(request({ action: 'reset_story_to_pipeline', storyId: 'story-b' }))).status).toBe(403);
    expect(db.operations.some(op => /^(update|delete|insert):/.test(op))).toBe(false);
  });
  it('allows the owner to reset their own story', async () => {
    const { handler, request } = setup();
    expect((await handler(request({ action: 'reset_story_to_pipeline', storyId: 'story-a' }))).status).toBe(200);
  });
  it.each(['system-key', 'admin'])('preserves legitimate global reset for %s', async token => {
    const { db, handler, request } = setup();
    const response = await handler(request({ action: 'reset_stuck_processing' }, token));
    expect(response.status).toBe(200);
    expect(db.operations).toContain('from:stories');
  });
  it('preserves the verified cron-secret reset', async () => {
    const { handler, request } = setup();
    expect((await handler(request({}, 'anon', { 'x-sync-secret': 'verified-job-secret' }))).status).toBe(200);
  });
  it('rejects an invalid cron secret', async () => {
    const { handler, request } = setup();
    expect((await handler(request({}, 'anon', { 'x-sync-secret': 'forged' }))).status).toBe(401);
  });
});

describe('Story-writing target ownership', () => {
  it('the real writing handler refuses the paired-ID attack before reading content or modifying stories', async () => {
    const { db, writingHandler, request } = setup();
    const response = await writingHandler(request({ topicArticleId: 'item-a', articleId: 'article-b' }));
    expect(response.status).toBe(403);
    expect(db.operations).not.toContain('from:stories');
    expect(db.operations.some(op => /^(update|delete|insert):/.test(op))).toBe(false);
  });
  it('refuses an owned feed item paired with the second user’s legacy article, including an ID collision', async () => {
    const { db, writing, request } = setup();
    const deny = await writing['requireWritingTargets'](request({}), db, {}, { topicArticleId: 'item-a', articleId: 'article-b' });
    expect(deny.status).toBe(403);
    expect(db.operations.some(op => /^(update|delete|insert):/.test(op))).toBe(false);
  });
  it('refuses the second user’s legacy article without a feed item', async () => {
    const { db, writing, request } = setup();
    expect((await writing['requireWritingTargets'](request({}), db, {}, { articleId: 'article-b' })).status).toBe(403);
  });
  it('allows both owned identifiers for normal writing', async () => {
    const { db, writing, request } = setup();
    expect(await writing['requireWritingTargets'](request({}), db, {}, { topicArticleId: 'item-a', articleId: 'article-a' })).toBeNull();
  });
  it('preserves verified scheduled writing', async () => {
    const { db, writing, request } = setup();
    expect(await writing['requireWritingTargets'](request({}, 'system-key'), db, {}, { articleId: 'article-b' })).toBeNull();
  });
  it('refuses an existing or race-recovered story belonging to the second user', async () => {
    const { db, auth, request } = setup();
    expect((await auth['requireFeedCaller'](request({}), db, {}, { storyId: 'story-b' })).status).toBe(403);
    expect(await auth['requireFeedCaller'](request({}), db, {}, { storyId: 'story-a' })).toBeNull();
  });
});
