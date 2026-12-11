import { describe, expect, it } from 'vitest';
import { promotionCodeIds, recordVoucherUses } from '../../supabase/functions/_shared/voucherUse';
import { normaliseCode, redeemLink, redeemOutcome } from '@/lib/voucherRedeem';

describe('money-off code counting from Stripe checkout', () => {
  const session = {
    id: 'cs_test_1',
    metadata: { user_id: 'u1', kind: 'subscription' },
    customer_details: { email: 'a@b.c' },
    discounts: [{ promotion_code: 'promo_ABC' }],
    total_details: { breakdown: { discounts: [{ discount: { promotion_code: { id: 'promo_ABC' } } }] } },
  };

  it('reads the promotion code once from the session', () => {
    expect(promotionCodeIds(session)).toEqual(['promo_ABC']);
    expect(promotionCodeIds({})).toEqual([]);
  });

  it('records the use with the session id so retries are not double counted', async () => {
    const calls: any[] = [];
    const service = { rpc: async (name: string, args: any) => (calls.push([name, args]), { data: { counted: true }, error: null }) };
    await recordVoucherUses(service, session);
    expect(calls).toEqual([['record_discount_voucher_use', { p_promotion_code_id: 'promo_ABC', p_session_id: 'cs_test_1', p_user_id: 'u1', p_email: 'a@b.c' }]]);
  });

  it('ignores sessions without a Curatr account', async () => {
    const service = { rpc: async () => { throw new Error('should not be called'); } };
    expect(await recordVoucherUses(service, { ...session, metadata: {} })).toEqual([]);
  });
});

describe('redeem link and outcomes', () => {
  it('builds the curatr.pro link', () => expect(redeemLink('spring3')).toBe('https://curatr.pro/redeem?code=SPRING3'));
  it('rejects junk codes', () => {
    expect(normaliseCode(' spring3 ')).toBe('SPRING3');
    expect(normaliseCode('x')).toBeNull();
    expect(normaliseCode('<script>')).toBeNull();
  });
  it('free access unlocks, a used code is refused, discounts go to pricing', () => {
    expect(redeemOutcome('A', { applied: true, kind: 'free_access', message: 'Pro unlocked for 3 months.' })).toEqual({ kind: 'free_access', message: 'Pro unlocked for 3 months.' });
    expect(redeemOutcome('A', { error: 'You have already used that code.' })).toEqual({ kind: 'error', message: 'You have already used that code.' });
    expect(redeemOutcome('A', { applied: false, kind: 'discount' })).toEqual({ kind: 'discount', code: 'A' });
  });
});
