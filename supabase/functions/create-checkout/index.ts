import { safeReturnOrigin } from '../_shared/returnOrigin.ts';
// Starts a Stripe Checkout session for a Curatr plan.
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { ownedCustomerByEmail, subscriptionIsFor } from '../_shared/stripeCustomer.ts';
import { getUser } from '../_shared/auth.ts';
import { handleAgencyBilling, isAgencyAction } from '../_shared/agencyBilling.ts';
import { planById, priceIdFor, type BillingInterval } from '../_shared/plans.ts';
import { ownerPack } from '../_shared/agencyPricing.ts';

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

  // Agency accounts: card packs, per-feed subscription and portal live in the shared agency module.
  const peek = await req.clone().json().catch(() => ({}));
  if (isAgencyAction(peek?.action)) return handleAgencyBilling(req, peek);

  try {
    const user = await getUser(req);
    if (!user?.email) return json({ error: 'Unauthorized' }, 401);

    const { plan: planId, voucherCode, returnUrl, interval, kind, pack: packId } = await req.json().catch(() => ({}));
    const billingInterval: BillingInterval = interval === 'year' ? 'year' : 'month';
    const isTopUp = kind === 'top_up';
    const plan = isTopUp ? null : planById(planId);
    if (!isTopUp && !plan) return json({ error: 'Unknown plan' }, 400);
    // Owner packs come only from the shared pack list; the client names a pack, never a price or credits.
    const pack = isTopUp ? ownerPack(packId ?? 'extra500') : null;
    if (isTopUp && !pack) return json({ error: 'Unknown pack' }, 400);

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
      apiVersion: '2023-10-16',
    });
    const service = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false } },
    );
    if (isTopUp) {
      const { data: hasPro, error: accessError } = await service.rpc('has_pro_access', { p_user_id: user.id });
      if (accessError || !hasPro) return json({ error: 'Pro is required before you can add credits.' }, 403);
    }

    // Reuse an existing Stripe customer where we can.
    let customerId: string | undefined;
    const { data: existing } = await service
      .from('subscribers')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (existing?.stripe_customer_id) {
      customerId = existing.stripe_customer_id;
    } else {
      // An email match only counts when Stripe records this account on the customer;
      // otherwise Checkout starts a new customer for this account.
      customerId = await ownedCustomerByEmail(stripe, user);
    }
    if (!isTopUp && customerId) {
      const subscriptions = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 10 });
      if (subscriptions.data.some((item) => (item.status === 'active' || item.status === 'trialing') && subscriptionIsFor(user.id, item))) {
        return json({ error: 'You already have Pro. Manage it from your dashboard.' }, 409);
      }
    }

    // Discount vouchers are applied through their Stripe promotion code.
    let discounts: { promotion_code: string }[] | undefined;
    const code = (voucherCode || '').trim().toUpperCase();
    if (code) {
      const { data: voucher } = await service
        .from('voucher_codes')
        .select('*')
        .eq('code', code)
        .maybeSingle();
      const usable =
        voucher &&
        voucher.is_active &&
        voucher.kind === 'discount' &&
        voucher.stripe_promotion_code_id &&
        (!voucher.expires_at || new Date(voucher.expires_at) > new Date()) &&
        (voucher.max_redemptions === null || voucher.redeemed_count < voucher.max_redemptions) &&
        (!voucher.plan || voucher.plan === plan?.id);
      if (!usable) return json({ error: 'That code cannot be used on this plan.' }, 400);
      discounts = [{ promotion_code: voucher!.stripe_promotion_code_id as string }];
    }

    const origin = safeReturnOrigin(returnUrl || req.headers.get('origin'));
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      customer_email: customerId ? undefined : user.email,
      line_items: [isTopUp
        ? { quantity: 1, price_data: { currency: 'gbp', unit_amount: pack!.price.GBP, product_data: { name: `Curatr credits: ${pack!.credits.toLocaleString('en-GB')}` } } }
        : { price: priceIdFor(plan!, billingInterval), quantity: 1 }],
      mode: isTopUp ? 'payment' : 'subscription',
      allow_promotion_codes: discounts ? undefined : true,
      discounts,
      success_url: `${origin}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: isTopUp ? `${origin}/dashboard` : `${origin}/pricing?checkout=cancelled`,
      metadata: { user_id: user.id, kind: isTopUp ? 'top_up' : 'subscription', plan: plan?.id || '', interval: billingInterval, pack_id: pack?.id || '', credits: pack ? String(pack.credits) : '', voucher_code: code || '' },
      subscription_data: isTopUp ? undefined : { metadata: { user_id: user.id, plan: plan?.id || 'pro', interval: billingInterval } },
    });

    return json({ url: session.url });
  } catch (e) {
    console.error('create-checkout failed', e);
    return json({ error: 'Could not start checkout. Please try again.' }, 500);
  }
});
