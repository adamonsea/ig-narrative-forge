// Reads the signed-in account's live subscription state from Stripe and stores it.
// Voucher-granted access that has not expired always wins.
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getUser, isSystemCaller } from '../_shared/auth.ts';
import { handleStripeEvent } from '../_shared/stripeEvents.ts';
import { handleAgencyBilling, isAgencyAction } from '../_shared/agencyBilling.ts';
import { isBillingEnforced } from '../_shared/allowance.ts';
import { normaliseEmail, hashEmail } from '../_shared/emailIdentity.ts';
import { MONTHLY_PRO_CREDITS, WELCOME_CREDITS, planByPriceId } from '../_shared/plans.ts';
import { grantOwnerTopUp } from '../_shared/ownerTopUp.ts';
import { ownedCustomerByEmail, subscriptionIsFor } from '../_shared/stripeCustomer.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  // Agency accounts: reconcile with Stripe (member) and the system sweep live in the shared agency module.
  const peek = await req.clone().json().catch(() => ({}));
  if (isAgencyAction(peek?.action)) return handleAgencyBilling(req, peek);

  // Signed Stripe webhook events, forwarded by the app's webhook route as a system call.
  if (peek?.action === 'stripe_event') {
    const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    if (!(await isSystemCaller(req, service))) return json({ error: 'Unauthorized' }, 401);
    if (typeof peek.event_id !== 'string' || !peek.event_id.startsWith('evt_')) return json({ error: 'Bad event' }, 400);
    try {
      const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', { apiVersion: '2023-10-16' });
      return json(await handleStripeEvent(stripe, service, peek.event_id));
    } catch (e) {
      console.error('stripe_event failed', e);
      return json({ error: 'Handler failed' }, 500);
    }
  }

  try {
    const user = await getUser(req);
    if (!user?.email) return json({ error: 'Unauthorized' }, 401);

    const service = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false } },
    );

    const { sessionId } = await req.json().catch(() => ({}));
    // Welcome credits: once per normalised email; once billing is enforced, only after email verification.
    const emailHash = await hashEmail(normaliseEmail(user.email));
    let welcomeAllowed = true;
    if (await isBillingEnforced(service, user.id)) {
      const { data: full } = await service.auth.admin.getUserById(user.id);
      const verified = !!full?.user?.email_confirmed_at;
      const { count } = await service.from('credit_grants').select('id', { count: 'exact', head: true })
        .eq('grant_type', 'welcome').eq('metadata->>email_hash', emailHash).neq('user_id', user.id);
      welcomeAllowed = verified && !count;
    }
    if (welcomeAllowed) {
      const welcome = await service.rpc('grant_user_credits', {
        p_user_id: user.id,
        p_amount: WELCOME_CREDITS,
        p_grant_type: 'welcome',
        p_source_key: 'welcome:v1',
        p_description: 'Welcome credits',
        p_metadata: { version: 1, email_hash: emailHash },
      });
      if (welcome.error) console.error('Welcome credit grant failed', welcome.error);
    }

    const { data: row } = await service
      .from('subscribers')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    // Unexpired voucher access short-circuits the Stripe lookup.
    if (
      row?.source === 'voucher' &&
      row.subscribed &&
      row.current_period_end &&
      new Date(row.current_period_end) > new Date()
    ) {
      const grantMonth = new Date().toISOString().slice(0, 7);
      const voucherGrant = await service.rpc('grant_user_credits', {
        p_user_id: user.id,
        p_amount: MONTHLY_PRO_CREDITS,
        p_grant_type: 'subscription',
        p_source_key: `voucher:${row.voucher_code_id || 'access'}:${grantMonth}`,
        p_description: 'Pro creative credits',
        p_expires_at: row.current_period_end,
        p_metadata: { source: 'voucher', voucher_code_id: row.voucher_code_id },
      });
      if (voucherGrant.error || !voucherGrant.data?.success) console.error('Voucher credit grant failed', voucherGrant.error || voucherGrant.data);
      return json({
        subscribed: true,
        plan: row.plan,
        source: 'voucher',
        current_period_end: row.current_period_end,
      });
    }

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
      apiVersion: '2023-10-16',
    });

    let topUp: { credited: number; balance?: number } | null = null;
    if (typeof sessionId === 'string' && sessionId.startsWith('cs_')) {
      const checkout = await stripe.checkout.sessions.retrieve(sessionId);
      if (checkout.metadata?.user_id !== user.id) return json({ error: 'Checkout does not belong to this account.' }, 403);
      const r = await grantOwnerTopUp(service, checkout as any);
      // Report this session's credits even when the webhook got there first.
      const { data: g } = await service.from('credit_grants').select('original_amount').eq('user_id', user.id).eq('source_key', `checkout:${checkout.id}`).maybeSingle();
      const { data: bal } = await service.from('user_credits').select('credits_balance').eq('user_id', user.id).maybeSingle();
      if (g) topUp = { credited: g.original_amount, balance: bal?.credits_balance ?? r.balance };
    }

    let customerId = row?.stripe_customer_id as string | undefined;
    // An email match only counts when Stripe records this account on the customer.
    if (!customerId) customerId = await ownedCustomerByEmail(stripe, user);

    // Recover paid top-ups even if the customer closed Checkout before returning.
    if (customerId) {
      const completed = await stripe.checkout.sessions.list({ customer: customerId, limit: 100 });
      for (const checkout of completed.data) {
        if (checkout.metadata?.user_id !== user.id) continue;
        try { await grantOwnerTopUp(service, checkout as any); } catch (e) { console.error('Top-up reconciliation failed', e); }
      }
    }

    let subscribed = false;
    let plan: string | null = null;
    let status: string | null = null;
    let periodEnd: string | null = null;
    let subscriptionId: string | null = null;
    let cancelAtPeriodEnd = false;

    if (customerId) {
      const subs = await stripe.subscriptions.list({
        customer: customerId,
        status: 'all',
        limit: 10,
      });
      const sub = subs.data.find((candidate) => (candidate.status === 'active' || candidate.status === 'trialing') && subscriptionIsFor(user.id, candidate));
      if (sub) {
        subscribed = true;
        status = sub.status;
        subscriptionId = sub.id;
        cancelAtPeriodEnd = sub.cancel_at_period_end;
        periodEnd = new Date(sub.current_period_end * 1000).toISOString();
        plan = planByPriceId(sub.items.data[0]?.price?.id)?.id ?? null;
        if (plan) {
          const grantMonth = new Date().toISOString().slice(0, 7);
          const grant = await service.rpc('grant_user_credits', {
            p_user_id: user.id,
            p_amount: MONTHLY_PRO_CREDITS,
            p_grant_type: 'subscription',
            p_source_key: `subscription:${sub.id}:${grantMonth}`,
            p_description: 'Pro creative credits',
            p_expires_at: periodEnd,
            p_metadata: { subscription_id: sub.id, period_start: sub.current_period_start, period_end: sub.current_period_end },
          });
          if (grant.error || !grant.data?.success) console.error('Subscription credit grant failed', grant.error || grant.data);
        }
      }
    }

    await service.from('subscribers').upsert(
      {
        user_id: user.id,
        email: user.email,
        stripe_customer_id: customerId ?? null,
        stripe_subscription_id: subscriptionId,
        subscribed,
        plan,
        status,
        source: 'stripe',
        current_period_end: periodEnd,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );

    return json({ subscribed, plan, status, source: 'stripe', current_period_end: periodEnd, cancel_at_period_end: cancelAtPeriodEnd, top_up: topUp });
  } catch (e) {
    console.error('check-subscription failed', e);
    return json({ error: 'Could not check your plan right now.' }, 500);
  }
});
