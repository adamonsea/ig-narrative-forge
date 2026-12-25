// Event writing costs no credits: no owner is ever reserved, charged or refused for an empty balance.
// The model key is unset here, so reaching the model shows up as "AI not configured".
import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { EVENT_COPY_CREDITS, generateEventCopy } from './generate.ts';

function stubDb(owner: { billing_exempt: boolean }, reserveOk: boolean) {
  const rpcs: string[] = [];
  const tables: Record<string, unknown> = {
    events: { id: 'e1', topic_id: crypto.randomUUID(), title: 'Quiz night', status: 'published', start_date: '2026-12-20', source_hash: 'h1' },
    feed_editorial_profiles: { enabled: true, languages: ['en'], genres: [], voice_rules: [], event_hashtag_min: 1, event_hashtag_max: 3 },
    topics: { created_by: 'owner-1', event_currency: 'GBP' },
    user_credits: owner,
    agency_feeds: null, event_field_edits: [], event_copy: [], event_captions: [],
  };
  const query = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'limit']) q[m] = () => q;
    q.maybeSingle = () => Promise.resolve({ data: tables[table] ?? null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [] }).then(ok);
    return q;
  };
  return {
    rpcs,
    from: query,
    rpc: (name: string) => { rpcs.push(name); return Promise.resolve({ data: name === 'reserve_user_credits' ? { success: reserveOk } : null, error: null }); },
  };
}

Deno.test('an owner with an empty balance reaches the model and nothing is reserved', async () => {
  Deno.env.delete('LOVABLE_API_KEY');
  const db = stubDb({ billing_exempt: false }, false);
  await assertRejects(() => generateEventCopy(db, { eventId: 'e1' }), Error, 'AI not configured');
  assertEquals(db.rpcs, []);
});

Deno.test('an exempt owner is treated the same: no reservation, no charge', async () => {
  Deno.env.delete('LOVABLE_API_KEY');
  const db = stubDb({ billing_exempt: true }, true);
  await assertRejects(() => generateEventCopy(db, { eventId: 'e1' }), Error, 'AI not configured');
  assertEquals(db.rpcs, []);
});

Deno.test('event writing is metered at 0 credits', () => assertEquals(EVENT_COPY_CREDITS, 0));
