import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { claimFreeIdea, visitorKey, FREE_IDEAS_PER_VISITOR, FREE_IDEAS_TOTAL } from './freeLimit.ts';

// Fake database mirroring claim_feed_idea's counting rules.
const fakeDb = () => {
  const uses = new Map<string, number>();
  let total = 0;
  return {
    rpc: async (_: string, a: any) => {
      const v = uses.get(a.p_visitor) ?? 0;
      if (v >= a.p_per_visitor) return { data: 'visitor_limit', error: null };
      if (total >= a.p_total) return { data: 'total_limit', error: null };
      uses.set(a.p_visitor, v + 1); total++;
      return { data: 'ok', error: null };
    },
  };
};

Deno.test('signed-out visitor gets 3 ideas, the 4th is refused', async () => {
  const db = fakeDb();
  const key = await visitorKey('1.2.3.4', 'zztest-device-1', 'salt');
  for (let i = 0; i < FREE_IDEAS_PER_VISITOR; i++) assertEquals(await claimFreeIdea(db, key), null);
  assertEquals((await claimFreeIdea(db, key))?.code, 'daily_limit');
});

Deno.test('another device on the same network keeps its own 3', async () => {
  const db = fakeDb();
  const a = await visitorKey('1.2.3.4', 'zztest-device-a', 'salt');
  const b = await visitorKey('1.2.3.4', 'zztest-device-b', 'salt');
  for (let i = 0; i < 3; i++) await claimFreeIdea(db, a);
  assertEquals(await claimFreeIdea(db, b), null);
});

Deno.test('daily total of 300 stops everyone signed out', async () => {
  const db = fakeDb();
  for (let i = 0; i < FREE_IDEAS_TOTAL; i++) {
    assertEquals(await claimFreeIdea(db, await visitorKey(`ip${i}`, 'zztest-device-x', 's')), null);
  }
  assertEquals((await claimFreeIdea(db, await visitorKey('new', 'zztest-device-y', 's')))?.code, 'daily_limit');
});

Deno.test('counting failure refuses rather than allowing unlimited use', async () => {
  const db = { rpc: async () => ({ data: null, error: { message: 'down' } }) };
  assertEquals((await claimFreeIdea(db, 'k'))?.code, 'limit_unavailable');
});
