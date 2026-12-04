# Super admin clean-up (Stage A only)

Goal: one clear `/admin` with four tabs, legacy hidden behind switches, nothing deleted. Out of scope: deleting any code (Stage B), impersonation, editing balances from the directory, attaching Up There Everywhere staff (louise@, adam@) to their agency (noted for later).

## 1. Inventory (checked 4 Dec 2026)

| Item | What it does | Last activity / data | Depends on it | Verdict |
|---|---|---|---|---|
| `/admin` Health tab · FeedHealthPanel | Per-feed health | `feed-health-hourly` cron ran 16:05 today | Owner health dots | KEEP → Overview & Health |
| Site stats · SiteStatsPanel | Visits, feed leads | `feed_leads` read via email-only policy | — | KEEP → Overview & Health |
| ReaderConsistencyPanel | `admin_reader_consistency` check | live | metrics rule in AGENTS.md | KEEP → Overview & Health |
| QueueManager | Old content-generation queue view | queue wrote today (5,464 rows) | live writer queue | MERGE → Overview & Health (read-only status line); old controls hidden |
| SourceHealthMonitor | Source health list | `source_health_checks` 2 Dec (80 rows) | daily monitor cron, owner Sources | KEEP → Overview & Health |
| ImageGenerationMetricsPanel + `/admin/ai-costs` | Picture/AI cost | metrics wrote today (4,915) | margin line on agencies | KEEP → Agencies (money) / link |
| SourceCleanup + `source-cleanup` fn | One-off orphan source clean | manual only | none found | RETIRE (flag) |
| `/design`, `/design/event-cards`, `/design/story-covers` | Design system + compares | — | project rule: /design is source of truth | KEEP /design → Settings & Tools; compares RETIRE (flag) |
| McpEntitlementsPanel + `mcp-entitlements-admin` | Grant ChatGPT/Claude access | 1 grant, 16 Sep | MCP feed access (customer-facing) | KEEP → Customers & Feeds |
| VoucherCodesPanel + `admin-vouchers`, `redeem-voucher` | Vouchers | 0 codes, 0 redemptions | redeem path on sign-up | KEEP → Settings & Tools (tables empty, small) |
| SatiricalBenchPanel + `image-model-bench` | Cartoon model bench | `image_bench_results` 41 rows, last 21 Oct | none | RETIRE (flag); results to Archive |
| ABTestDashboard | Experiment results | `ab_test_events` still writing today (2,613) via `useABTestTracking` in feed SubscribeMenu | live feed tracking | Screen RETIRE (flag); writer untouched; data to Archive |
| WaitlistPanel + 6 `waitlist-*` fns | Waitlist + questionnaire | 4 people (last 6 Aug), 4 answers (last 7 Aug) incl. social@mohartmusic.com | public sign-up form? (verify step 1) | Screen RETIRE → Archive; `waitlist-signup` KEEP if any page still posts to it |
| `waitlist-followup-daily` cron | Follow-up emails | runs weekdays 10:00 | nothing live | RETIRE: unschedule, keep code (confirm it has sent nothing since Aug) |
| `/admin/agencies` (AgencyAdminPage) | Agencies, overheads, margin | built this week | agency billing | KEEP → Agencies tab |
| `image_generation_tests`, `error_tickets` | Old test/ticket tables | 0 rows | none | RETIRE (no screen; leave tables) |
| Other cleanup fns (`cleanup-parliamentary-test-data`, `cleanup-misplaced-articles`, `bulk-cleanup-articles`, `duplicate-cleanup`, `pipeline-cleanup`, `cleanup-invalid-parliamentary-mentions`, `cleanup-offtracking-parliamentary-votes`, `reactivate-and-test-source`) | One-off repairs | no cron; step 1 checks callers | verify | RETIRE if no caller, else KEEP |
| Crons (38 others: scrapers, drip, publish, roundups, insights, sentiment, reddit, backups, health, queue alert, agency sweep, cleanups) | Feed pipeline and alerts | all ran in last 7 days | live feeds | KEEP all |

Step 1 re-checks every “verify” row by searching callers and `function_edge_logs` before any flag goes off.

## 2. Data rule
No table dropped, no row deleted. Retired data stays reachable in a read-only **Archive** section in Settings & Tools: waitlist + questionnaire answers, experiment results (`ab_test_events` summary), bench results, plus a “Download CSV” per table (admin-guarded, generated on demand, no copy stored).

## 3. Stage A mechanics
- New flags in `featureFlags.ts`: `ADMIN_LEGACY_QUEUE`, `ADMIN_SOURCE_CLEANUP`, `ADMIN_BENCH`, `ADMIN_EXPERIMENTS`, `ADMIN_WAITLIST`, `ADMIN_DESIGN_COMPARES`, all off. Off = hidden from nav, route redirects to `/admin`. One switch per area restores it.
- Unschedule `waitlist-followup-daily` only (record its command in the migration so re-scheduling is one line). Function code kept.
- Stage B (delete code) waits for Adam's go after two quiet weeks.

## 4. Roles model
| Role | Source | Can |
|---|---|---|
| Superadmin (Adam) | `user_roles.role='superadmin'` | Everything: platform, money, all customers |
| Curatr admin | `has_role('admin')` | Keep as alias for now (no holders). Later: support view, no money |
| Agency admin | `agency_members.role='admin'` | Own agency billing, team, moves, export |
| Agency staff | `agency_members.role='staff'` | Own agency feeds, spend, view record |
| Feed owner | `topics.created_by` / `can_manage_topic` | Own feeds only |

Checks: all `/admin` tabs → `has_role('admin')` (superadmin passes). Money actions (overheads, agency hold, grant allowance, reverse top-up, vouchers, MCP grants) → new `is_superadmin()` server-side, replacing the email check. `/agency` → existing agency RPC guards.

## 5. Hard-coded email → one setting
- New `platform_settings` row `owner_alert_email` (system-only table, value adamonsea@gmail.com) + `_shared/ownerEmail.ts` helper for functions, falling back to the same address if unset.
- Alert/waitlist functions read the helper. `admin-vouchers` uses `is_superadmin()`.
- `useAuth.isProductOwner` → derived from superadmin role (only Adam holds it, so behaviour identical).
- RLS: replace the two email policies (`source_health_checks`, `feed_leads`) with additive new policies using `has_role(...,'superadmin')`, then drop only the old email policy in the same migration after a check that Adam still reads rows.

## 6. New screens
- Agencies tab embeds AgencyAdminPage; `/admin/agencies` redirects to `/admin?tab=agencies`.
- Customers & Feeds (read-only): search by email or feed name; shows plan (Free/Pro/Agency/billing-exempt), credit balance, 30-day spend, feeds with Desk + public links, agency membership, MCP access. One guarded `admin_customer_directory(q)` RPC (superadmin/admin only, reads `user_credits`, `credit_transactions`, `topics`, `agency_members`).

## 7. What agency customers see at /agency (confirmed in code)
Feeds, balance and allocations, Buy credits, Move credits, Card and invoices / Start plan (admin), Team invites (admin), Record (ledger), monthly Download. Missing for self-service: per-feed warning settings view, past monthly exports beyond the current month picker (verify), and a link from each feed to its Desk. Listed, not built here.

## 8. Build steps (each followed by feed_smoke, tenant_isolation, separation sweep, Eastbourne/Lisbon first-page baseline)
1. Verify “verify” rows (callers, logs, waitlist sign-up form). Stop if anything is live.
2. Owner email setting + helper + `is_superadmin()`; swap functions and two RLS policies. Check: test alert from each of the 5 alert functions reaches Adam; Adam still reads both tables.
3. Flags + 4-tab layout; move panels. Check: every KEEP screen loads signed in as Adam.
4. Archive section + CSV downloads. Check: waitlist and questionnaire rows visible.
5. Customers & Feeds RPC + screen; SQL test that a non-admin gets nothing.
6. Unschedule waitlist follow-up. Check: cron list = 38 active, all feed jobs unchanged.
7. Update AGENTS.md (roles, owner email rule), roadmap. No frontend publish.

## 9. Estimate
18–28 credits.
