// Counts money-off voucher codes used in Stripe Checkout (called from the signed webhook).
// Promotion codes come from the session Stripe returns, never from metadata the browser set.
export function promotionCodeIds(session: any): string[] {
  const ids = new Set<string>();
  const add = (p: unknown) => {
    const id = typeof p === 'string' ? p : (p as any)?.id;
    if (typeof id === 'string' && id.startsWith('promo_')) ids.add(id);
  };
  for (const d of session?.discounts ?? []) add(d?.promotion_code);
  for (const d of session?.total_details?.breakdown?.discounts ?? []) add(d?.discount?.promotion_code);
  return [...ids];
}

export async function recordVoucherUses(service: any, session: any) {
  const userId = session?.metadata?.user_id;
  if (!userId) return [];
  const out = [];
  for (const promo of promotionCodeIds(session)) {
    const { data, error } = await service.rpc('record_discount_voucher_use', {
      p_promotion_code_id: promo,
      p_session_id: session.id,
      p_user_id: userId,
      p_email: session.customer_details?.email ?? session.customer_email ?? null,
    });
    if (error) console.error('voucher use not recorded', promo, error.message);
    out.push(data ?? { counted: false });
  }
  return out;
}
