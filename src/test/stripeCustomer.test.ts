import { describe, expect, it } from 'vitest';
import { customerBelongsTo, subscriptionIsFor } from '../../supabase/functions/_shared/stripeCustomer';

describe('which Stripe customer belongs to an account', () => {
  it('never accepts a customer on a matching email alone', () => {
    expect(customerBelongsTo('me', { metadata: {} }, [{ metadata: {} }], [{ status: 'complete', metadata: {} }])).toBe(false);
  });
  it('refuses a customer whose records name another account', () => {
    expect(customerBelongsTo('me', { metadata: { user_id: 'them' } }, [{ metadata: { user_id: 'them' } }])).toBe(false);
  });
  it('accepts a customer, subscription or completed checkout that names the account', () => {
    expect(customerBelongsTo('me', { metadata: { user_id: 'me' } })).toBe(true);
    expect(customerBelongsTo('me', {}, [{ metadata: { user_id: 'me' } }])).toBe(true);
    expect(customerBelongsTo('me', {}, [], [{ status: 'complete', metadata: { user_id: 'me' } }])).toBe(true);
  });
  it('ignores a checkout that was never completed', () => {
    expect(customerBelongsTo('me', {}, [], [{ status: 'open', metadata: { user_id: 'me' } }])).toBe(false);
  });
  it('never counts a subscription recorded for another account', () => {
    expect(subscriptionIsFor('me', { metadata: { user_id: 'them' } })).toBe(false);
    expect(subscriptionIsFor('me', { metadata: { user_id: 'me' } })).toBe(true);
    expect(subscriptionIsFor('me', { metadata: {} })).toBe(true);
  });
});
