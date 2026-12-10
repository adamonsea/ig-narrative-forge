import { safeReturnOrigin } from './returnOrigin.ts';
// Agency billing module (agency accounts): per-feed subscription, credit packs, reconciliation with
// Stripe (polling, no webhook, like Pro), included credits per paid period, refunds, once-only alert
// emails. Entry point: handleAgencyBilling(req, body), dispatched from create-checkout (buy/subscribe/
// portal) and check-subscription (reconcile, system sweep). Access: agency members for their own
// agency, agency admins for subscription/portal, system for the sweep.
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getUser, isSystemCaller, isAdmin } from './auth.ts';
import { AGENCY_FEED_PRICE, AGENCY_INCLUDED_CREDITS, agencyPack, type AgencyCurrency } from './agencyPricing.ts';
import { senderFor, SITE_URL } from './brandConfig.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export const isAgencyAction = (a: unknown) => typeof a === 'string' && a.startsWith('agency_');

function stripeClient(): Stripe | null {
  const key = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
  // Test mode only until agencies are switched live on purpose.
  if (!key.startsWith('sk_test') && !key.startsWith('rk_test') && Deno.env.get('AGENCY_STRIPE_LIVE') !== 'true') return null;
  return new Stripe(key, { apiVersion: '2023-10-16' });
}

async function activeFeedCount(service: any, agencyId: string): Promise<number> {
  const { data } = await service.from('agency_feeds').select('topic_id, topics!inner(is_archived, is_active)').eq('agency_id', agencyId);
  return (data ?? []).filter((r: any) => !r.topics?.is_archived && r.topics?.is_active !== false).length;
}

async function ensureCustomer(stripe: Stripe, service: any, agency: any, email: string): Promise<string> {
  if (agency.stripe_customer_id) return agency.stripe_customer_id;
  const c = await stripe.customers.create({ name: agency.name, email: email || undefined, metadata: { agency_id: agency.id } });
  await service.rpc('agency_set_billing', { p_agency: agency.id, p_customer: c.id, p_subscription: null, p_status: agency.sub_status, p_start: agency.sub_period_start, p_end: agency.sub_period_end, p_quantity: agency.sub_quantity });
  return c.id;
}

export async function reconcileAgency(stripe: Stripe, service: any, agency: any) {
  const out: Record<string, unknown> = { agency: agency.id };
  if (!agency.stripe_customer_id) return out;
  // Paid packs land once (ref = Stripe session id); credits come from our config, never the client.
  const sessions = await stripe.checkout.sessions.list({ customer: agency.stripe_customer_id, limit: 100 });
  let topups = 0;
  for (const s of sessions.data) {
    if (s.metadata?.kind !== 'agency_top_up' || s.metadata?.agency_id !== agency.id) continue;
    const pack = agencyPack(s.metadata?.pack_id ?? '');
    if (!pack || s.mode !== 'payment' || s.payment_status !== 'paid') continue;
    const { data } = await service.rpc('agency_credit_topup', {
      p_agency: agency.id, p_credits: pack.credits, p_source: 'card', p_ref: `card:${s.id}`,
      p_amount_paid: (s.amount_total ?? 0) / 100, p_currency: (s.currency ?? '').toUpperCase(), p_stripe_ref: s.id, p_invoice_ref: null, p_note: `${pack.name} pack`,
    });
    if (data && !data.duplicate) topups++;
    // Refunds and disputes reverse only unspent credits (in proportion to the amount refunded).
    if (s.payment_intent && s.amount_total) {
      const refunds = await stripe.refunds.list({ payment_intent: String(s.payment_intent), limit: 20 });
      for (const r of refunds.data) {
        if (r.status !== 'succeeded') continue;
        const credits = Math.round(pack.credits * (r.amount / s.amount_total));
        if (credits > 0) await service.rpc('agency_reverse_topup', { p_agency: agency.id, p_credits: credits, p_ref: `refund:${r.id}`, p_note: 'Card refund' });
      }
      const pi = await stripe.paymentIntents.retrieve(String(s.payment_intent), { expand: ['latest_charge'] });
      const ch: any = pi.latest_charge;
      if (ch?.disputed) await service.rpc('agency_reverse_topup', { p_agency: agency.id, p_credits: pack.credits, p_ref: `dispute:${ch.id}`, p_note: 'Card dispute' });
    }
  }
  out.topups = topups;
  // Subscription: status, included credits per paid period, quantity follows active feeds.
  const subs = await stripe.subscriptions.list({ customer: agency.stripe_customer_id, status: 'all', limit: 10 });
  const mine = subs.data.filter((x) => x.metadata?.agency_id === agency.id);
  const sub = mine.find((x) => !['canceled', 'incomplete_expired'].includes(x.status)) ?? mine[0];
  if (sub) {
    const item = sub.items.data[0];
    const wanted = await activeFeedCount(service, agency.id);
    let qty = item?.quantity ?? 0;
    if (item && (sub.status === 'active' || sub.status === 'trialing') && wanted > 0 && wanted !== qty) {
      await stripe.subscriptionItems.update(item.id, { quantity: wanted });
      qty = wanted; out.quantity_synced = wanted;
    }
    await service.rpc('agency_set_billing', {
      p_agency: agency.id, p_customer: agency.stripe_customer_id, p_subscription: sub.id, p_status: sub.status,
      p_start: new Date(sub.current_period_start * 1000).toISOString(), p_end: new Date(sub.current_period_end * 1000).toISOString(), p_quantity: qty,
    });
    if (sub.status === 'active' || sub.status === 'trialing') {
      const { data: n } = await service.rpc('agency_grant_allowance', { p_agency: agency.id, p_period: `${sub.id}:${sub.current_period_start}`, p_credits: AGENCY_INCLUDED_CREDITS });
      out.allowances = n;
    }
    out.sub_status = sub.status;
  }
  return out;
}

/** Email each new alert once to the agency's confirmed members and Curatr admins (test agencies: admins only). */
export async function sendAgencyAlerts(service: any) {
  const key = Deno.env.get('RESEND_API_KEY');
  const { data: alerts } = await service.from('agency_alerts').select('*').is('emailed_at', null).limit(50);
  if (!alerts?.length) return 0;
  const { data: admins } = await service.from('user_roles').select('user_id').in('role', ['admin', 'superadmin']);
  const adminIds = [...new Set((admins ?? []).map((a: any) => a.user_id as string))];
  let sent = 0;
  for (const a of alerts) {
    const { data: agency } = await service.from('agencies').select('name, is_test').eq('id', a.agency_id).maybeSingle();
    const { data: members } = await service.from('agency_members').select('user_id').eq('agency_id', a.agency_id);
    const ids = agency?.is_test ? adminIds : [...new Set([...(members ?? []).map((m: any) => m.user_id as string), ...adminIds])];
    const to: string[] = [];
    for (const id of ids) {
      const { data } = await service.auth.admin.getUserById(id);
      if (data?.user?.email && data.user.email_confirmed_at) to.push(data.user.email);
    }
    if (key && to.length) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: senderFor('Curatr'), to, subject: `${agency?.name ?? 'Your agency'}: credits`, text: `${a.message}\n\n${SITE_URL}/agency` }),
      }).catch((e) => console.warn('agency alert email failed', e));
    }
    await service.from('agency_alerts').update({ emailed_at: new Date().toISOString() }).eq('id', a.id);
    sent++;
  }
  return sent;
}

export async function handleAgencyBilling(req: Request, body: Record<string, unknown>): Promise<Response> {
  const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  try {
    const action = String(body.action ?? '');
    const system = await isSystemCaller(req, service);

    if (action === 'agency_sweep') {
      if (!system) return json({ error: 'Not allowed' }, 403);
      const stripe = stripeClient();
      const { data: agencies } = await service.from('agencies').select('*').not('stripe_customer_id', 'is', null);
      const results = [];
      if (stripe) for (const a of agencies ?? []) results.push(await reconcileAgency(stripe, service, a).catch((e) => ({ agency: a.id, error: String(e) })));
      return json({ ok: true, stripe: !!stripe, results, emailed: await sendAgencyAlerts(service) });
    }

    const user = system ? null : await getUser(req);
    if (!system && !user) return json({ error: 'Unauthorized' }, 401);
    const agencyId = String(body.agencyId ?? '');
    const { data: agency } = await service.from('agencies').select('*').eq('id', agencyId).maybeSingle();
    if (!agency) return json({ error: 'Agency not found' }, 404);
    let role: string | null = 'admin';
    if (user) {
      const { data: m } = await service.from('agency_members').select('role').eq('agency_id', agencyId).eq('user_id', user.id).maybeSingle();
      role = m?.role ?? ((await isAdmin(service, user.id)) ? 'admin' : null);
    }
    if (!role) return json({ error: 'Not allowed' }, 403);

    const stripe = stripeClient();
    if (!stripe) return json({ error: 'Card payments are not switched on yet.' }, 503);
    const origin = safeReturnOrigin(body.returnUrl || req.headers.get('origin'), SITE_URL);
    const currency = agency.currency as AgencyCurrency;

    if (action === 'agency_reconcile') return json(await reconcileAgency(stripe, service, agency));

    if (action === 'agency_buy_pack') {
      const pack = agencyPack(String(body.packId ?? ''));
      if (!pack) return json({ error: 'Unknown pack' }, 400);
      const customer = await ensureCustomer(stripe, service, agency, user?.email ?? '');
      const session = await stripe.checkout.sessions.create({
        customer, mode: 'payment',
        line_items: [{ quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: pack.price[currency], product_data: { name: `Curatr credits: ${pack.name} (${pack.credits.toLocaleString('en-GB')})` } } }],
        success_url: `${origin}/agency?checkout=success`, cancel_url: `${origin}/agency?checkout=cancelled`,
        metadata: { kind: 'agency_top_up', agency_id: agency.id, pack_id: pack.id },
      });
      return json({ url: session.url });
    }

    if (role !== 'admin') return json({ error: 'Only an agency admin can do this.' }, 403);

    if (action === 'agency_subscribe') {
      if (agency.stripe_subscription_id && ['active', 'trialing', 'past_due'].includes(agency.sub_status ?? '')) return json({ error: 'This agency already has a subscription.' }, 409);
      const qty = Math.max(1, await activeFeedCount(service, agency.id));
      const customer = await ensureCustomer(stripe, service, agency, user?.email ?? '');
      const session = await stripe.checkout.sessions.create({
        customer, mode: 'subscription',
        line_items: [{ quantity: qty, price_data: { currency: currency.toLowerCase(), unit_amount: AGENCY_FEED_PRICE[currency], recurring: { interval: 'month' }, product_data: { name: 'Curatr agency feed' } } }],
        success_url: `${origin}/agency?checkout=success`, cancel_url: `${origin}/agency?checkout=cancelled`,
        metadata: { kind: 'agency_subscription', agency_id: agency.id },
        subscription_data: { metadata: { agency_id: agency.id } },
      });
      return json({ url: session.url });
    }

    if (action === 'agency_portal') {
      if (!agency.stripe_customer_id) return json({ error: 'No card on file yet.' }, 400);
      const p = await stripe.billingPortal.sessions.create({ customer: agency.stripe_customer_id, return_url: `${origin}/agency` });
      return json({ url: p.url });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error('agency billing failed', e);
    return json({ error: 'Could not complete that. Please try again.' }, 500);
  }
}
