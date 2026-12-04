# Agency accounts: credits, limits and monitoring (paid by invoice)

Two agencies to start ("SWC Partnership", "Up There Everywhere"), kept fully separate. One switch, `FEATURES.agencies`; off = product exactly as today. Saved to .lovable/plan/agency-accounts.md on approval.

## What exists today (checked)
- Feed access: `can_manage_topic` allows only the feed creator (`topics.created_by`), admins and system. `topic_memberships` (topic, user, role) exists but grants **no** edit rights. So there's no working team model to reuse; agency access is added to `can_manage_topic` itself.
- Credits are per user: `user_credits` (balance, `billing_exempt`, `billing_enforce_test`), `credit_transactions` and `credit_grants`.
- Meter: `meterUsage` in `_shared/allowance.ts` writes `usage_events` (payer, feed, kind, credits, shadow, outcome) and calls `checkUsageAlerts` (75/90/100% owner emails). Charging happens only when `billing_enforced_for(owner)`.
- Pause: `automationGate(feed, kind)` uses `automation_pause_reason(owner, kind)`. It is used in automated-scheduler, queue-processor, drip-feed-scheduler, auto-illustrate-stories, illustration-batch-poller and scrape-whats-on.

## a) Data shape (all new, additive)
```text
agencies            id, name, status (active|hold), hold_message, created_at
agency_members      agency_id, user_id, invited_email, accepted_at        (staff logins)
agency_feeds        topic_id (unique), agency_id, client_name, allocation_balance
agency_ledger       id, agency_id, topic_id|null, kind, amount, pot_after,
                    feed_after|null, invoice_ref, note, actor_id, ref_id (unique), created_at
                    kind: topup | allocate | reallocate_out | reallocate_in | spend | adjust
agency_alerts       agency_id, topic_id|null, level (80|100|hold), period, sent_at  (once only)
agencies.pot_balance  (unallocated credits)
```
- `topics.created_by` doesn't change, so today's owner, RLS and tenant rules still hold. Agency rights are added on top.
- `can_manage_topic(feed)` gains one more OR: the caller is in `agency_members` for that feed's agency, and the switch is on. Every existing guard (RPCs, `requireFeedCaller`) inherits it with no other edits.
- Agency feeds use the agency ledger, not the owner's `user_credits`. Owners without an agency feed use exactly today's path.
- Grants: authenticated users can read only through guarded RPCs, never by direct select on the ledger. Writes are security-definer RPCs only.

## b) Spend and pause
- **Spend:** `meterUsage` gets one early branch: if the feed is in `agency_feeds` and the switch is on, call system-only `agency_spend(feed, credits, ref_id)`. It takes credits from `allocation_balance` (and never takes it below 0), writes a `spend` ledger row (idempotent on `ref_id`) and writes the same `usage_events` row with `outcome='charged'` and `shadow=false`. The shadow "would have cost" figure keeps coming from `usage_events`. Reads and free actions send 0 credits and are never recorded as spend.
- **Pause:** `automation_pause_reason` gets one early branch for agency feeds: `agency_hold` if the agency is on hold, `agency_empty` if the feed's allocation can't cover the kind's minimum cost. No owner-level billing switch applies to agency feeds, so `automationGate` skips them for real. Both pause reasons also need a feed-level variant (today's takes an owner).
- **Where it's checked, so nothing slips through:** the 6 gate users above, plus the paths that cost credits but aren't gated today. Step 1 confirms these by search: universal-topic-scraper / gather entry points, enhanced-content-generator (writer), story-illustrator and groupArt, animate-illustration, suggest-feed-setup / suggest-content-sources / extract-content-from-upload (the meterUsage callers). Each of these calls `automationGate` or a pre-check before spending. A manual Desk action on a paused feed returns one plain message. It never fails silently or half-runs.
- **Never touched:** publishing, published stories, the feed, RSS, widgets, emails of existing content. Pausing never unpublishes, deletes or hides anything.

## c) Warnings and emails
- **When:** after each spend, and after each allocate/reallocate, `agency_check_alerts` runs. Pot at 80% used (of what has been topped up since the last refill) or a feed allocation at 80% used gives level 80. Zero gives level 100. A hold or unhold gives level hold.
- **Who:** all agency staff (Desk banner on that agency's feeds + email) and Adam (admin email + admin view).
- **No repeat spam:** one row per (agency, feed, level, period) in `agency_alerts`. Period resets on the next top-up or allocation. The banner persists, but the email is sent once.
- **Wording:**
  - 80%: "{Feed} has used 80% of its credits. If it runs out, new stories stop arriving and being written, and pictures stop being made. Published stories and the live feed stay up."
  - Zero: "{Feed} is out of credits. New stories and pictures are paused. Your live feed stays up. Move credits to it or ask for a top-up."
  - Hold: "{Agency} is on hold. New stories and pictures are paused on all feeds. Live feeds stay up." plus `hold_message`.
- Agency feeds skip the existing `checkUsageAlerts` owner emails, so nobody gets two sets.

## d) Screens
- **Admin (`/admin/agencies`):** a list with pot, allocated, spent this month, warnings and hold state. Agency drawer actions: Top up (amount > 0, invoice ref, date, note), Hold / Lift hold (+ message), Add staff email, Attach feed. Calls go through admin-only server RPCs.
- **Agency (`/agency`, staff only):** the pot, a feed list with allocation, used this month and status. Allocate/Move in the drawer (positive whole numbers; can't exceed the source). Usage per feed: credits used by kind and "what this would have cost" from `usage_events`. The ledger shows running balances. Desk banner on affected feeds. Workspace design system, DeskCard/WorkspaceDrawer, listed on /design first.
- Staff invite: Adam adds the email. When that person signs up or signs in with that email, they are linked (no new email system; reuse the existing auth email only if Adam asks).

## e) Moving an existing feed in later
Admin-only `agency_attach_feed(feed, agency, client_name)`: it inserts an `agency_feeds` row with allocation 0 and writes a ledger note. The owner (`created_by`) and all content stay unchanged. Past usage stays in the owner's history. Detaching removes the row; any leftover allocation goes back to the pot (ledger rows). Real customer feeds only on Adam's word.

## f) Build steps (each followed by feed_smoke, tenant_isolation, separation sweep, Eastbourne/Lisbon output + first-card timing vs baseline; stop on any difference)
1. Baseline capture, plus confirm the full list of credit-costing paths and which are ungated. Check: the list is written down.
2. Migration: tables, grants, RLS, guarded RPCs (topup, hold, attach, allocate, move, spend, read views), switch off. Check: SQL test with two test agencies (A/B), staff of A can't read or change B, staff can't top up or lift a hold, negative or over amounts are refused, every change is in the ledger.
3. `can_manage_topic` agency branch. Check: A staff manage A's test feed only; existing owner and admin cases are unchanged (tenant_isolation).
4. Meter + gate branches; gate the ungated paths. Check: on a test feed, spend lowers the allocation; at 0, gather/writer/pictures skip and live stories are untouched; a hold pauses all of an agency's feeds; non-agency feeds show identical `usage_events` outcomes.
5. Alerts + emails. Check: 80/zero/hold each fire once, banner text, a top-up resets it.
6. Admin screens. Check: admin browser test with test agencies.
7. Agency screens + Desk banner. Check: staff view with simulated claims; phone width.
8. Extend `tenant_isolation.sql` to two agencies; AGENTS rule; roadmap. Switch on only for test agencies. No frontend publish.

## g) Credit estimate
About 35–55 credits.

## Technical notes
- All credit-changing RPCs are SECURITY DEFINER, start with `is_internal_or_admin()` (top-up, hold, attach) or the agency-member check (allocate/move, positive amounts, within the agency), and use row locks (`FOR UPDATE`) on pot/allocation.
- `agency_spend` is service-role only. Clients never write balances.
- Billing-exempt accounts, Adam's feeds and Stripe code paths aren't touched; the new branches only run when `agency_feeds` has the feed and the switch is on.
