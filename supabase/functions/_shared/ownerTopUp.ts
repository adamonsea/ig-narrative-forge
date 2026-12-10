// Owner credit top-ups: one grant and one reversal rule, used by the return check
// (check-subscription) and the signed Stripe webhook. Credits come from the shared pack list,
// never from the client or from Stripe metadata amounts; each session is credited once.
import { ownerPack } from './agencyPricing.ts';

type Session = { id: string; mode?: string | null; payment_status?: string | null; metadata?: Record<string, string> | null };

/** Credits a paid owner top-up session is worth, or 0. Older sessions without a pack were 500-credit top-ups. */
export function ownerTopUpCredits(s: Session): number {
  if (s.mode !== 'payment' || s.payment_status !== 'paid' || s.metadata?.['kind'] !== 'top_up') return 0;
  const id = s.metadata?.['pack_id'];
  if (!id) return 500;
  return ownerPack(id)?.credits ?? 0;
}

export const ownerTopUpKey = (sessionId: string) => `checkout:${sessionId}`;

export async function grantOwnerTopUp(service: any, s: Session): Promise<{ credited: number; duplicate: boolean; balance?: number }> {
  const userId = s.metadata?.['user_id'];
  const credits = ownerTopUpCredits(s);
  if (!userId || !credits) return { credited: 0, duplicate: false };
  const { data, error } = await service.rpc('grant_user_credits', {
    p_user_id: userId,
    p_amount: credits,
    p_grant_type: 'top_up',
    p_source_key: ownerTopUpKey(s.id),
    p_description: `${credits.toLocaleString('en-GB')} credit top-up`,
    p_metadata: { checkout_session_id: s.id, pack_id: s.metadata?.['pack_id'] ?? null },
  });
  if (error || !data?.success) throw error || new Error(data?.error || 'Credit grant failed');
  return { credited: data.duplicate ? 0 : credits, duplicate: !!data.duplicate, balance: data.new_balance };
}

/** Take back unspent credits for a refund (share of the amount) or dispute (all). Once per ref. */
export async function reverseOwnerTopUp(service: any, s: Session & { amount_total?: number | null }, ref: string, amount: number | null) {
  const userId = s.metadata?.['user_id'];
  const credits = ownerTopUpCredits(s);
  if (!userId || !credits) return null;
  const share = amount && s.amount_total ? Math.round(credits * (amount / s.amount_total)) : credits;
  if (share <= 0) return null;
  const { data } = await service.rpc('reverse_user_topup', {
    p_user_id: userId, p_source_key: ownerTopUpKey(s.id), p_credits: share, p_ref: ref, p_note: ref.startsWith('dispute:') ? 'Card dispute' : 'Card refund',
  });
  return data;
}
