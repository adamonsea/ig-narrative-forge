// Stripe event handling for the signed webhook (src/routes/api/public/stripe-webhook.ts verifies the
// signature, then hands the event id to check-subscription as a system call). The event is re-read
// from Stripe by id, sessions/refunds/subscriptions are re-read too, and credits come only from the
// shared pack list. Grants are once per session, so the return check, the agency sweep and this
// handler can all run without double-crediting.
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { reconcileAgency } from './agencyBilling.ts';
import { grantOwnerTopUp, reverseOwnerTopUp } from './ownerTopUp.ts';
import { planByPriceId } from './plans.ts';
import { recordVoucherUses } from './voucherUse.ts';

export const HANDLED_STRIPE_EVENTS = [
  'checkout.session.completed', 'charge.refunded', 'charge.dispute.created',
  'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted',
] as const;

export async function handleStripeEvent(stripe: Stripe, service: any, eventId: string): Promise<Record<string, unknown>> {
  const event = await stripe.events.retrieve(eventId);
  const out: Record<string, unknown> = { type: event.type };
  const agencyById = async (id?: string | null) => {
    if (!id) return null;
    const { data } = await service.from('agencies').select('*').eq('id', id).maybeSingle();
    return data;
  };

  switch (event.type) {
    case 'checkout.session.completed': {
      const s = await stripe.checkout.sessions.retrieve((event.data.object as Stripe.Checkout.Session).id, { expand: ['total_details.breakdown'] });
      if (s.metadata?.kind === 'subscription') out.vouchers = await recordVoucherUses(service, s);
      if (String(s.metadata?.kind ?? '').startsWith('agency_')) {
        const agency = await agencyById(s.metadata?.agency_id);
        if (agency) out.agency = await reconcileAgency(stripe, service, agency);
      } else if (s.metadata?.kind === 'top_up') {
        out.owner = await grantOwnerTopUp(service, s as any);
      }
      break;
    }
    case 'charge.refunded':
    case 'charge.dispute.created': {
      const obj = event.data.object as any;
      const charge = await stripe.charges.retrieve(String(event.type === 'charge.refunded' ? obj.id : obj.charge));
      if (!charge.payment_intent) break;
      const s = (await stripe.checkout.sessions.list({ payment_intent: String(charge.payment_intent), limit: 1 })).data[0];
      if (!s) break;
      if (s.metadata?.kind === 'agency_top_up') {
        const agency = await agencyById(s.metadata?.agency_id);
        if (agency) out.agency = await reconcileAgency(stripe, service, agency);
      } else if (s.metadata?.kind === 'top_up') {
        if (event.type === 'charge.dispute.created') {
          out.owner = await reverseOwnerTopUp(service, s as any, `dispute:${charge.id}`, null);
        } else {
          const refunds = await stripe.refunds.list({ payment_intent: String(charge.payment_intent), limit: 20 });
          const done = [];
          for (const r of refunds.data) if (r.status === 'succeeded') done.push(await reverseOwnerTopUp(service, s as any, `refund:${r.id}`, r.amount));
          out.owner = done;
        }
      }
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = await stripe.subscriptions.retrieve((event.data.object as Stripe.Subscription).id);
      if (sub.metadata?.agency_id) {
        const agency = await agencyById(sub.metadata.agency_id);
        if (agency) out.agency = await reconcileAgency(stripe, service, agency);
      } else if (sub.metadata?.user_id) {
        // Owner Pro status only; monthly credits stay with the return check, keyed per period.
        const live = sub.status === 'active' || sub.status === 'trialing';
        const { data: row } = await service.from('subscribers').select('source').eq('user_id', sub.metadata.user_id).maybeSingle();
        if (row && row.source !== 'voucher') {
          await service.from('subscribers').update({
            stripe_subscription_id: sub.id, subscribed: live, status: sub.status,
            plan: live ? planByPriceId(sub.items.data[0]?.price?.id)?.id ?? null : null,
            current_period_end: live ? new Date(sub.current_period_end * 1000).toISOString() : null,
            updated_at: new Date().toISOString(),
          }).eq('user_id', sub.metadata.user_id);
          out.owner = { status: sub.status };
        }
      }
      break;
    }
  }
  return out;
}
