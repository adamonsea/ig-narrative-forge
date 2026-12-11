import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Runs the real edge-function handlers with fake Stripe and database clients.
function load(path: string, imports: Record<string, unknown>) {
  const js = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  let handler!: (req: Request) => Promise<Response>;
  const Deno = { env: { get: () => 'x' }, serve: (fn: typeof handler) => { handler = fn; } };
  new Function('require', 'exports', 'Deno', 'console', js)((id: string) => imports[id] ?? {}, {}, Deno, { log() {}, warn() {}, error() {} });
  return handler;
}
const req = (body: unknown) => new Request('https://x.invalid', { method: 'POST', body: JSON.stringify(body) });

describe('admin-vouchers', () => {
  it('creates amount-off codes as GBP Stripe coupons', async () => {
    const coupons: any[] = [];
    class Stripe {
      coupons = { create: async (a: any) => (coupons.push(a), { id: 'co_1' }) };
      promotionCodes = { create: async () => ({ id: 'promo_1' }) };
    }
    const q: any = { insert: () => q, select: () => q, single: async () => ({ data: { id: 'v1' }, error: null }) };
    const handler = load('supabase/functions/admin-vouchers/index.ts', {
      'https://esm.sh/stripe@14.21.0': { default: Stripe },
      'https://esm.sh/@supabase/supabase-js@2': { createClient: () => ({ from: () => q }) },
      '../_shared/auth.ts': { getUser: async () => ({ id: 'owner', email: 'o@x.y' }) },
      '../_shared/plans.ts': { planById: () => ({ id: 'pro' }) },
      '../_shared/ownerEmail.ts': { isSuperadmin: async () => true },
    });
    const res = await handler(req({ action: 'create', code: 'ZZTEST5', kind: 'discount', amountOffCents: 500 }));
    expect(res.status).toBe(200);
    expect(coupons[0]).toMatchObject({ amount_off: 500, currency: 'gbp' });
  });
});

describe('redeem-voucher', () => {
  const voucher = { id: 'v1', code: 'FREE3', kind: 'free_access', plan: 'pro', is_active: true, expires_at: null, max_redemptions: 1, redeemed_count: 0 };
  const make = (v: any, redeemedBy: string[] = []) => {
    let userId = '';
    const from = (table: string) => {
      const q: any = { select: () => q, eq: (k: string, val: string) => { if (k === 'user_id') userId = val; return q; },
        maybeSingle: async () => ({ data: table === 'voucher_codes' ? v : redeemedBy.includes(userId) ? { id: 'r' } : null }) };
      return q;
    };
    return load('supabase/functions/redeem-voucher/index.ts', {
      'https://esm.sh/@supabase/supabase-js@2': { createClient: () => ({ from, rpc: async () => ({ data: { success: true, months: 3 }, error: null }) }) },
      '../_shared/auth.ts': { getUser: async (r: Request) => ({ id: r.headers.get('x-user') ?? 'u1', email: 'u@x.y' }) },
      '../_shared/plans.ts': { planById: () => ({ id: 'pro', name: 'Pro' }) },
    });
  };
  it('unlocks Pro for a new account', async () => {
    const body = await (await make(voucher)(req({ code: 'free3' }))).json();
    expect(body).toMatchObject({ applied: true, message: 'Pro unlocked for 3 months.' });
  });
  it('refuses a code that is used up', async () => {
    const res = await make({ ...voucher, redeemed_count: 1 })(req({ code: 'FREE3' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('That code has already been fully used.');
  });
  it('refuses an account that already used it', async () => {
    const res = await make({ ...voucher, max_redemptions: null }, ['u1'])(req({ code: 'FREE3' }));
    expect((await res.json()).error).toBe('You have already used that code.');
  });
  it('refuses an expired code', async () => {
    const res = await make({ ...voucher, expires_at: '2020-01-01' })(req({ code: 'FREE3' }));
    expect((await res.json()).error).toBe('That code has expired.');
  });
});
