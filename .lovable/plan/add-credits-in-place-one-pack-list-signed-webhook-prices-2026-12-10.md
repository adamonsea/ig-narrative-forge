# Add credits in place, one pack list, signed webhook, £ prices

Estimate: 9–14 credits (actual: see meter). Test mode only.

## What I found (checked today)
- The one pack list already exists: `AGENCY_PACKS` in `_shared/agencyPricing.ts` (re-exported in `src/lib/agencyPricing.ts`), not `agencyPacks.ts`. Extra 500 £12, Small 4,400 £100, Medium 11,000 £250, Large 22,000 £500.
- Owners use a separate single top-up: `TOP_UP_PRICE_ID` / `TOP_UP_CREDITS` in `_shared/plans.ts`, currently £8. That is the duplicate to remove.
- "Add credits" on the dashboard plan bar links to /pricing.
- **Conflict with the agency plan:** the plan says credits land in "the existing Stripe webhook handler". There isn't one. The agency module was built with polling ("polling, no webhook, like Pro"): credits, refunds and disputes are settled when `check-subscription` reconciles, plus the system sweep.
- The new Curatr Stripe account has no webhook endpoints (read via the Stripe API).
- Automatic currency conversion: Stripe's API has no read for this setting, so I can't confirm its state from here. I'll try again in build, or you can see it in Stripe Dashboard → Settings → Payments → Adaptive Pricing. I won't change it.

## The flow
```text
Add credits ─► sheet:  Extra 500   £12   [Buy]
                       Small 4,400 £100  [Buy]  Best value
                       Medium 11,000 £250 [Buy]
                 │ not Pro: "Top-ups come with Pro." · Upgrade
                 ▼
             Stripe Checkout (test)
                 ▼
back on dashboard ─► "4,400 credits added. Balance 5,420."
```
- Opens over the dashboard (bottom sheet on phone). One row per pack, one Buy. "Best value" goes on the pack with the lowest price per credit, worked out from the config, not hard-coded.
- Cancelling closes quietly.

## Steps
1. **One pack list.** Add an `owner` flag to packs in `agencyPricing.ts` (Extra 500, Small, Medium yes; Large no). Remove `TOP_UP_PRICE_ID`/`TOP_UP_CREDITS` from `plans.ts`. Owner top-ups use `price_data` from the pack in GBP, the same way agency packs do. The £8 test price is archived in Stripe, not deleted. Check: a test shows owners see three packs and agencies see four.
2. **Owner checkout.** `create-checkout` `kind: 'top_up'` takes `pack_id`, refuses packs not marked for owners, and keeps the Pro check. The metadata carries pack_id and credits from the config.
3. **Signed webhook (new).** A new `stripe-webhook` function, reachable without sign-in and checked only by Stripe's signature. On `checkout.session.completed` with paid status it re-reads the session from Stripe, takes the credits from the config by pack_id and grants them once per session id. Owners use the existing grant RPC. Agencies use `agency_credit_topup`, which already works once per session id. `charge.refunded` and `charge.dispute.created` call the existing agency reversal (and the owner equivalent). Subscription events call the same reconcile as `check-subscription`. The return check and the sweep stay, so whichever runs first wins and the other adds nothing.
4. **Stripe endpoint.** Create the test-mode endpoint for checkout.session.completed, charge.refunded, charge.dispute.created and customer.subscription.created/updated/deleted. Store its signing secret as `STRIPE_WEBHOOK_SECRET`.
5. **Sheet and confirmation.** `TopUpSheet` in the `WorkspaceDrawer` pattern, added to /design first, opened from `PlanStatus`. On return the dashboard runs the existing check, then shows the credits added and the new balance once.
6. **£ copy.** Pricing page and meta: Pro £15 a month, £150 a year, top-ups from £12. Plan settings amounts 1500 / 15000.

## Checks
- Tests: owner/agency pack lists; credits come from the config; replaying a session grants nothing; a refund reverses only unspent credits.
- Stripe test mode: a signed test event is accepted and an unsigned one refused; a webhook replay adds nothing.
- Agency against the new account: a test agency buys a GBP pack (credits land once) and a test refund reverses it. Owner top-up: needs you signed in with card 4242, because I can't sign in as an owner.
- Playwright: the sheet, best value, and the not-Pro line. feed_smoke and tenant_isolation.
- Backend live once deployed; the sheet and pricing copy need a publish.

## Flags for you
- The £8 price from this morning is replaced by £12.
- AGENTS.md says Stripe work lives only in `_shared/agencyBilling.ts` for agencies. The webhook will call into it rather than copying its logic.
- Roadmap entry "Owner top-up sheet + Stripe webhook" gets added once you approve (plan mode can't edit the roadmap).
