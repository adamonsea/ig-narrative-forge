# Add credits in place, and £ prices

Estimate: 4–7 credits (actual: see meter). Test mode only.

## What I found
- "Add credits" on the dashboard plan bar links to /pricing.
- Ordinary owners have only one pack today: 500 credits (£8 test price). The multi-pack list (Extra 500, Small, Medium, Large) belongs to agency accounts only.
- Checkout already supports a top-up and only lets Pro owners buy one.
- Nothing listens for Stripe events. Credits are added when the owner returns and the app checks the payment, and each payment is credited only once.
- The pricing page still says "$19 a month" and "500 credits for $10". The plan settings still hold the dollar amounts.

## Decision needed
There is one owner pack, so the sheet would show one pack and nothing to compare. Options:
1. Ship with the single £8 pack now. The sheet supports more packs, and a "Best value" tag appears once there are two or more. (Recommended.)
2. Add more owner packs now. Tell me the sizes and £ prices.

## The flow
```text
Add credits ─► sheet: [500 credits · £8] [Buy]
                 │ not Pro: "Top-ups come with Pro." · Upgrade
                 ▼
             Stripe Checkout (test)
                 ▼
back on dashboard ─► "500 credits added. Balance 1,520."
```
- Sheet opens over the dashboard (bottom sheet on phone). One row per pack: size, £ price, a Buy button.
- Return lands on the dashboard, adds the credits and shows a short confirmation with the new balance. Cancelling closes quietly.

## £ prices
- Pricing page and its description: Pro £15 a month, £150 a year, 500 credits for £8.
- Plan settings amounts: 1500 / 15000 pence.

## Technical details
- `_shared/plans.ts`: add `TOP_UP_PACKS` (id, credits, pence, priceId); `TOP_UP_PRICE_ID`/`TOP_UP_CREDITS` derive from it, so existing code keeps working. Set `amountCents` to 1500 / 15000.
- `create-checkout`: accept an optional `pack` id (default = current pack). Success URL `/dashboard?topup=done&session_id=…`.
- `check-subscription`: credit the pack bought on that session instead of a fixed 500. The once-only guard stays.
- New `TopUpSheet` (workspace `WorkspaceDrawer` pattern, added to /design first), opened from `PlanStatus`. Not-Pro state uses `has_pro_access` via the existing plan status.
- Confirmation reads the balance after `check-subscription` returns, then clears the URL flag.
- Tests: pack lookup and credits granted per pack; checks for "not Pro is refused".
- Checks: test purchase with card 4242 as a signed-in Pro owner (needs you, as I can't sign in), plus a Playwright check of the sheet and the not-Pro line. feed_smoke and tenant_isolation.
- Needs a publish for the sheet and the pricing page; backend changes are live once deployed.
