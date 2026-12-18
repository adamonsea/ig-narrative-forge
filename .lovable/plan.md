# Paid-publishing gate and Billing exempt switch

Goal: when billing is switched on, only paid or exempt owners can make a feed public, and a super admin can set "Billing exempt" per account. Out of scope: prices, the credit meter, what exempt means for charging.

How we will know it works: a non-exempt, unpaid account is refused when it tries to go public (only with enforcement on) and sees the upgrade box; an exempt account goes public; the toggle appears in Admin > Customers and only a super admin can flip it.

## What I found (checked in the live database and code today)

- Billing enforcement is off (`billing_enforce` = false), so nothing is blocked today.
- A server-side publish gate already exists in two places, but it only accepts a paid plan. It ignores `billing_exempt`:
  - `set_topic_distribution` (the publish and channel switches) returns `pro_required`.
  - The `enforce_paid_distribution` rule on the feeds table refuses any direct change that turns a feed or channel on, and forces new feeds to start private.
- So today, if enforcement went on, an exempt account that is not a super admin would be blocked. That is the real gap.
- The gate only stops switching on. Nothing takes an already-public feed offline when enforcement starts.
- The dashboard feed list publishes by a direct save, not the guarded call. The server would still refuse it, but the owner would see "couldn't save" rather than the upgrade box.
- 14 accounts exist. 1 is exempt (Adam). 2 are on a paid plan. 9 have no credits record yet.
- Of the 7 unpaid public feeds you listed, only pokemon-junior is actually live. The other 6 are archived or switched off.
- New accounts default to not exempt already. No change needed.
- No audit record exists for exempt changes.

## Plan

### 1. One rule for "may publish"
- Add one database function, `can_publish_publicly(owner)`: true when enforcement is off for that owner, or the owner is paid, or the owner is exempt.
- Use it in both existing gates in place of the paid-only check. No new gate, no new place to keep in step.
- Scope stays as now: it guards turning on the feed and its channels (email, RSS, widget, ChatGPT & Claude). Turning things off is never blocked.

### 2. What a blocked owner sees
- The existing upgrade box ("Ready to share this feed?" with "Unlock with Pro"), everywhere.
- Fix the dashboard feed list so its publish switch uses the guarded call and opens the same box, not a generic error.
- A new feed made by a blocked owner starts private, as it does now.

### 3. One-off backfill
- Set `billing_exempt = true` for existing accounts, creating the missing credits record with a zero balance where there is none. Runs once, keyed to accounts created before the change, so later sign-ups are untouched.
- Count: 11 accounts by default (13 not yet exempt, minus the 2 paying accounts; see Decision 1). 9 of them need a new record.
- Each backfilled account gets an audit line: "set by backfill", with the date.

### 4. Super admin toggle and audit trail
- New small table `billing_exempt_changes`: account, new value, who, when, note. No direct access for anyone; read and written only through guarded functions.
- New function `admin_set_billing_exempt(account, on)`: refuses anyone who is not a super admin, updates the flag, writes the audit line. Ordinary admins are refused too.
- The customers search result gains `billing_exempt`, `exempt_changed_by` and `exempt_changed_at`.
- Admin > Customers: one "Billing exempt" switch per account, with a single small line under it: "Changed by name, date". Quiet save indicator, inline error with retry. Admins who are not super admins see the value but no switch.

### 5. Checks (no test accounts created, no emails sent)
All run as SQL with simulated sign-ins inside a transaction that is rolled back, using the per-account test switch `billing_enforce_test`, so the global flag is never touched.
- Non-exempt, unpaid account, enforcement off: can publish. Pass expected.
- Same account, enforcement on for it: refused via the guarded call, and refused via a direct save.
- Exempt account, enforcement on: can publish.
- Paid account, enforcement on: can publish.
- Non-super-admin calling the toggle: refused, flag unchanged, no audit line.
- Super admin calling the toggle: flag changes, one audit line with their id and time.
- Backfill counts before and after; confirm nothing else on those rows changed.
- Unit tests for the rule, customer separation tests, feed smoke test, build.
- Preview: open Admin > Customers, flip a switch on and back, check phone width and console.

## Decisions for Adam

1. Paying accounts in the backfill. Exempt means "metered, never charged", so making the 2 paying accounts exempt would stop charging them for pictures once billing goes on. Recommendation: leave those 2 out (they pass the gate anyway). Say if you want all 13.
2. Channels for exempt accounts. RSS, the widget, ChatGPT & Claude and audio briefings check for a paid plan at read time, even with enforcement off. So an exempt account could switch them on and they still would not serve. Recommendation: leave as is in this change, and treat it as a separate small job, since it changes what readers get today.
3. Agency feeds. The paid check does not recognise agency membership. No agency members exist yet, so nothing is affected now. Recommendation: handle before the first agency goes live, not here.

## Technical details

- Migration 1: `can_publish_publicly(uuid)` (security definer, not callable by app roles), swap into `set_topic_distribution` and `enforce_paid_distribution`; table `billing_exempt_changes` with row-level security on and no policies; `admin_set_billing_exempt`; extend `admin_customer_directory`.
- Migration 2 (data): backfill `user_credits` with `on conflict (user_id) do update`, plus audit rows.
- Code: `src/components/admin/CustomersDirectory.tsx` (switch and line), `src/components/TopicManager.tsx` (guarded call and `ProGateDialog`), one test file for the rule.
- AGENTS.md: one line, "who may publish is decided only by `can_publish_publicly`".
- Not touched: `allowance.ts`, `automation_pause_reason`, charging, reader functions, feed layout, Desk.

## Risks

- Low for readers: with enforcement off, the new rule returns true for everyone, so behaviour is identical.
- The feeds-table rule runs on every feed save that touches those switches; the new function adds one small lookup.
- Exempt already bypasses the story limits, trial end and one-feed limit. The backfill therefore gives existing accounts those too. That matches "nobody is cut off", but is worth knowing.

## Estimate

5 to 8 credits: gate and rule 1 to 2, backfill 1, toggle and audit 2 to 3, checks 1 to 2.
