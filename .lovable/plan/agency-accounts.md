# Agency accounts: card-paid credit pots, limits and monitoring

Agencies buy credits by card, spend them across their feeds and track spend per feed so they can pass costs on to clients. Adam's invoice top-up stays as a fallback. Two agencies to start, kept fully separate: SWC Partnership (GBP) and Up There Everywhere (SEK). One switch, `FEATURES.agencies`; when it is off, the product is exactly as today. Saved to .lovable/plan/agency-accounts.md on approval.

## What exists today (checked)
- Feed access: `can_manage_topic` allows only the feed creator, admins and the system. `topic_memberships` grants no edit rights, so agency access is added to `can_manage_topic` itself.
- Credits are per user (`user_credits`, `credit_transactions`, `credit_grants`).
- Meter: `meterUsage` in `_shared/allowance.ts` writes `usage_events` and owner alerts. Charging happens only when `billing_enforced_for(owner)`.
- Pause: `automationGate` → `automation_pause_reason(owner, kind)`. It is used in automated-scheduler, queue-processor, drip-feed-scheduler, auto-illustrate-stories, illustration-batch-poller and scrape-whats-on.
- Checkout: `create-checkout` already runs `mode: 'payment'` for user top-ups (metadata `kind: 'top_up'`, `credits`). The rates (`src/lib/billing.ts`) are: 1 credit = 2¢ list rate, write 1, quick or Autopilot picture 1, medium 4, high 17, reel 5, animation 8/50, audio 30.

## a) Data shape (additive)
```text
agencies          id, name, currency (GBP|SEK), status (active|hold), hold_message, pot_balance
agency_members    agency_id, user_id, role (admin|staff), added_by        (confirmed emails only)
agency_invites    agency_id, email, role, invited_by, expires_at           (links on confirmed sign-in)
agency_feeds      topic_id (unique), agency_id, client_name, allocation_balance (may go < 0)
agency_ledger     id, agency_id, topic_id|null, kind, credits, pot_after, feed_after,
                  source (card|invoice|system|staff), stripe_ref, amount_paid, currency,
                  invoice_ref, note, actor_id, ref_id UNIQUE, created_at
                  kind: topup | allocate | move_out | move_in | spend | reversal | shortfall_flag
agency_alerts     agency_id, topic_id|null, level (80|100|hold), period, sent_at
```
- `topics.created_by` doesn't change. `can_manage_topic` gains one OR: the caller is a member of the feed's agency (switch on).
- **Feeds created by agency staff join their agency automatically.** This is an insert trigger on topics. It applies only when the creator is in exactly one agency and the switch is on. Allocation starts at 0.
- Reads go through guarded RPCs only. Writes go only through SECURITY DEFINER functions.

## b) Credits in: one shared top-up function
- `agency_credit_topup(agency, credits, source, ref, amount_paid, currency, note)` is service-role only, and idempotent on `ref_id` (the Stripe session id or `invoice:<ref>`). It accepts positive credits only, adds to the pot and writes one ledger row. Both paths below call it.
- **Card:** in `create-checkout`, a new branch `kind: 'agency_top_up'` with `agency_id` and `pack_id` in the metadata. The caller must be an agency admin or staff member of that agency. The price comes from the pack config in the agency's currency (`price_data`, so there are no hard-coded Stripe price ids per currency). Credits are granted in the existing Stripe webhook handler (confirmed in step 1) on `checkout.session.completed` with `payment_status=paid`. The handler checks the signature, re-reads the session from Stripe and takes the credits and amount from our pack config, never from client claims.
- **Invoice (fallback):** an admin screen calls an admin-only server function → the same function, with source 'invoice'.
- **Refunds and disputes** (`charge.refunded`, `charge.dispute.created`): reverse `min(credits bought, unallocated pot + unspent allocations)`, taking it from the pot first. Any shortfall writes a `shortfall_flag` row and emails Adam. Past rows are never edited.

## c) Pack config (one place: `_shared/agencyPacks.ts`, re-exported in `src/lib`)
Three packs, the same credits in every currency; only the price differs. The fee allowance and cost basis are in the same file.

| Pack | Credits | GBP | SEK |
|---|---|---|---|
| Small | 4,400 | £100 | 1,400 kr |
| Medium | 11,000 | £250 | 3,500 kr |
| Large | 22,000 | £500 | 7,000 kr |

### Margin maths (gross margin = (price − Stripe fees − provider cost) / price)
- **Provider cost per credit (worst case):** `api_usage` over 30 days shows OpenAI pictures averaging $0.0131 each, and a quick picture costs 1 credit. That is the most expensive credit we can see: $0.0131 ≈ £0.0104 ≈ 0.140 kr (at £1 = $1.26 and £1 = 13.5 kr). The writer's cost per call isn't logged (`cost_usd` is 0), so I've assumed it is cheaper per credit. Step 1 checks that.
- **Fee allowance (GBP):** 3.25% + £0.20 (worst case, an international card).
- **Fee allowance (SEK):** 2.5% EEA card + 2% currency conversion + about 2.7 kr.

| Pack | Price | Fees | Provider cost | Margin |
|---|---|---|---|---|
| Small GBP | £100 | £3.45 | £45.76 | **50.8%** |
| Medium GBP | £250 | £8.33 | £114.40 | **51.0%** |
| Large GBP | £500 | £16.45 | £228.80 | **50.9%** |
| Small SEK | 1,400 kr | 65.7 kr | 617.8 kr | **51.2%** |
| Medium SEK | 3,500 kr | 160.2 kr | 1,544.4 kr | **51.3%** |
| Large SEK | 7,000 kr | 317.7 kr | 3,088.8 kr | **51.3%** |

**Flags:**
- All packs clear 50%, but only just, at the worst-case picture cost. Packs at roughly £100 = 5,000 credits (today's 2¢ rate) would drop to about 44%, which is why the packs above give fewer credits.
- SEK margins move with the exchange rate. About an 8% fall in the krona puts SEK packs under 50%. The config stores the rate assumption, and Adam reviews prices quarterly.
- Medium and high pictures, animation and audio aren't logged per tier, so their real margins are unverified.

## d) Spend and pause
- **Spend:** `meterUsage` gets an early branch for agency feeds → system-only `agency_spend(feed, credits, ref_id)`. It **records the full spend even if the allocation goes below zero**, then the feed pauses. There is no free overspend and the ledger stays true. The overspend is at most one action. `usage_events` keeps the same row, with `outcome='charged'`, so "what this would have cost" still works. Reads and free actions cost 0 and are never recorded as spend.
- **Pause:** `automation_pause_reason` gets a feed-level agency branch: `agency_hold`, or `agency_empty` when the allocation is ≤ 0. It's enforced in the 6 gated functions plus every credit-costing path that isn't gated today. Step 1 lists them; the suspects are the gather entry points, enhanced-content-generator, story-illustrator/groupArt, animate-illustration, suggest-feed-setup, suggest-content-sources and extract-content-from-upload. A manual action on a paused feed returns one plain message.
- **Never touched:** publishing, live stories, the feed, RSS, widgets and existing emails. Pausing never unpublishes, deletes or hides anything.

## e) Warnings and emails
- **When:** checked after each spend or allocation. Level 80 fires when the pot or a feed's allocation reaches 80% used since its last refill. Level 100 fires at ≤ 0. Hold and unhold fire their own alert.
- **Who:** agency admins and staff (Desk banner + email) and Adam.
- **No repeat spam:** each email is sent once per (agency, feed, level, period), and a refill resets it.
- **Wording:**
  - 80%: "{Feed} has used 80% of its credits. If it runs out, new stories stop arriving and being written, and pictures stop being made. Published stories and the live feed stay up."
  - Zero: "{Feed} is out of credits. New stories and pictures are paused. Your live feed stays up. Buy credits or move some to this feed."
  - Hold: "{Agency} is on hold. New stories and pictures are paused on all feeds. Live feeds stay up." plus Adam's message.
- Agency feeds skip the existing owner usage emails.

## f) Roles and screens
- **Adam (admin, `/admin/agencies`):** creates the agency (name, currency, first agency admin email), invoice top-up, hold or lift hold, attach feed, and a cross-agency view: pot, allocation and spend per feed, warnings, holds and refund shortfalls.
- **Agency admin:** everything staff can do, plus invite and remove colleagues and buy packs. Invites link only after that person signs in with a **confirmed** email matching the invite. An admin can't remove the last agency admin.
- **Staff (`/agency`):** see the pot and feeds, allocate or move credits (positive whole numbers, within the source balance), see usage per feed (credits used by kind and what it would have cost), the ledger with running balances, and the Desk banner.
- **Spend export:** a CSV per feed per month, also available for all feeds in a month. It has the client name, feed, credits by kind, total credits and money value at the agency's own pack price (the average price paid per credit in its last pack, in its currency). Built on the server from the ledger, so figures match the screen.
- Screens use the workspace design system (DeskCard, WorkspaceDrawer, /design first).

## g) Moving an existing feed in later
Admin-only `agency_attach_feed(feed, agency, client_name)` starts with allocation 0 and writes a ledger note. The owner and content stay as they are. Detaching returns any unspent allocation to the pot. Real customer feeds only on Adam's word.

## h) Build steps (after each: feed_smoke, tenant_isolation, separation sweep, Eastbourne/Lisbon output + first-card timing vs baseline; stop on any difference)
1. Baseline. List every credit-costing path and the ungated ones, find the Stripe webhook handler, and measure the writer's real cost per credit. Check: the list is written and the margin table is re-confirmed.
2. Migration: tables, grants, RLS, guarded RPCs, the auto-join trigger, switch off. Check: SQL test with two test agencies. A can't see or change B; staff can't top up, lift a hold or invite (only an agency admin can); negative amounts are refused; each change appears in the ledger once; a repeat `ref_id` is ignored.
3. `can_manage_topic` agency branch + auto-join. Check: A's staff manage only A's feeds; an owner or admin outside agencies is unchanged.
4. Pack config + shared top-up function + invoice path. Check: an invoice top-up lands once.
5. Card path in `create-checkout` + webhook (Stripe test mode, test agency). Check: a test card buys a GBP pack and a SEK pack; credits land once; replaying the webhook adds nothing; a test refund reverses only unspent credits and flags any shortfall.
6. Meter + gate branches; gate the missing paths. Check: spend can take a feed below zero by one action, then it pauses; live stories are untouched; a hold pauses all of an agency's feeds; non-agency `usage_events` are identical to before.
7. Alerts + emails. Check: each level fires once, and a refill resets it.
8. Admin screens. Check: browser test with test agencies.
9. Agency screens, invites, Desk banner, spend export. Check: the staff view with simulated claims, phone width, and CSV totals that match the ledger.
10. Extend `tenant_isolation.sql` to two agencies; AGENTS rule; roadmap. Switch on for test agencies only. No frontend publish; Stripe stays in test mode.

## i) Pricing check of existing plans (report only, no build)
Assumes a USD price paid by an international card: 3.25% + 2% conversion + about $0.25.

| Action | Pro ($0.019 per credit, 1,000 credits for $19) | Top-up ($0.020 per credit, 500 for $10) |
|---|---|---|
| Fees per credit | ~$0.00125 | ~$0.00155 |
| Quick or Autopilot picture (1 credit, cost $0.0131) | **~24% ⚠** | **~27% ⚠** |
| Story written (1 credit, cost not logged) | likely 70%+ if under $0.004 | likely 70%+ if under $0.004 |
| Medium picture (4 credits, cost not split out) | unverified | unverified |
| Gathering (Firecrawl ~$0.006 per page) | not charged to credits; a pure cost | not charged to credits; a pure cost |

**Flags:**
- Quick and Autopilot pictures are well under 50% on both Pro and top-ups.
- Gathering is unpriced.
- Writer and medium-picture costs need logging before a real margin can be shown.

## Out of scope (later)
Agency self sign-up, automatic top-up when low, volume discounts, and VAT handling (Adam to confirm with his accountant: UK seller, Swedish business customer).

## Technical notes
- Credit RPCs lock rows (`FOR UPDATE`), take positive amounts only and write one ledger row each. `agency_spend` and `agency_credit_topup` are service-role only. Clients never write balances.
- Stripe: `price_data` per pack and currency in test mode. The webhook is signature-verified and idempotent on the session id.
- Billing-exempt accounts, Adam's feeds and today's Stripe products and charging aren't touched. The new branches run only for feeds in `agency_feeds` with the switch on.

## Credit estimate
About 55–80 credits.

## Approved change (4 Dec, replaces packs-only pricing)
- Subscription per active agency feed: £49 / 649 kr a month; one Stripe subscription per agency, quantity = active agency feeds.
- 1,000 included credits per feed per paid period (idempotent per Stripe period), spent before the pot, no rollover.
- Packs (one config): Extra 500 = £12 / 165 kr; Small/Medium/Large as above.
- Gathering costs no credits. Failed payment: Pro grace rule, then pause.
- Admin overheads table + monthly margin line.
