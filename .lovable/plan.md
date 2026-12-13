# Scaling plan: 1,000 feeds, in priority order

Goal: Gather, writing and pictures keep running smoothly at 100 customers × 10 feeds, with no change to how owners use the Desk, Sources or feeds.
Out of scope: proxy layer, connection-pool tuning, any redesign.
How we'll know it works: a timed load rehearsal (step 9) where every due feed is gathered within its hour, nothing is starved, and no step hits the 150s limit.

Each step is small, shipped and checked on its own (quiet stewardship). Step 0 confirms the assessment's findings against the live database before anything is built on them.

## Step 0. Confirm the baseline (read-only, half a day)
- Live cron jobs and schedules for the sweepers, queue processor and illustrator.
- How feeds' next run times cluster by minute today.
- Source mix: share of RSS vs page reading vs Firecrawl (from each source's last successful method).
- Firecrawl use per day against the 100-credit cap, and the current plan tier.
- Count of live policies still calling the sign-in check without the fast wrapper.
Output: a one-page baseline that steps 1 to 9 measure against.

## Step 1. Spread the schedule (small, safe, ships first)
- Add random jitter when a feed's next run is set (for example up to 20% of its frequency, capped), so feeds stop re-bunching on the same minute.
- One-off spread of existing next run times across the hour.
- Test: the jitter rule in a unit test (never earlier than now, never beyond the cap).

## Step 2. Time-budgeted sweep
- The hourly sweep stops starting new feeds at about 100s, returns cleanly, and the next run picks up the oldest-due feeds first.
- Same budget for the source scheduler.
- Test: a sweep with more due feeds than the budget allows finishes the rest on the next run, in due order, with none skipped.

## Step 3. Gather queue (the main change)
- A `gather_jobs` table: one row per source per run, with status, attempts, next attempt time and last error. Service-role only, guarded like other job tables.
- The sweep only enqueues. A worker, called every minute, claims a small batch with skip-locked, gathers each source with its own deadline, and retries with backoff.
- Follows the existing writing queue pattern rather than a new system. Gather now (owner button) enqueues and shows the quiet "sent" status; existing feedback copy is kept.
- Feed health and the 12 Dec style health report read from the jobs, so failing sources are visible per source.
- Rollout behind a switch: run old and new side by side on one feed, compare stored stories, then switch all feeds.
- Tests: claim never double-picks a job; a failed job retries and gives up after the limit; archived feeds and inactive sources are never enqueued (existing rule).

## Step 4. Firecrawl headroom
- Move the 100-credit daily cap into a setting, with a per-feed share so one feed cannot use it all.
- Decide plan tier with Adam once step 0 shows real use (Standard: 100,000 credits, 25 concurrent).
- Route sources that repeatedly get blocked through Firecrawl first rather than direct fetch.
- Keep the identifiable user-agent with contact details; RSS-first stays the rule.

## Step 5. AI bursts
- Retry 429s with backoff and Retry-After in the illustrator and the writing router.
- A global cap on concurrent picture jobs; backlog goes to the existing batch route.
- Move the long Midjourney wait off the request path (poll from a job) so it can't hit the 150s limit.
- Tests: 429 then success retries; 429 forever stops at the limit and leaves the credit reservation released.

## Step 6. Close the link-safety gaps
- Replace raw fetches of source links in the older scrapers and extractors with the redirect-safe fetch.
- Add a check that fails if new code raw-fetches a source link.
- Tests: private address and redirect-to-private are refused on every path.

## Step 7. Policy speed sweep
- One migration rewriting the older policies to the fast sign-in wrapper, with no change to who can see what.
- Re-run tenant isolation checks before and after; results must match.

## Step 8. Public feed caching and cost view
- Short cache headers on public feed pages (for example 60s with stale-while-revalidate), never on owner pages.
- An admin-only per-feed cost view: Firecrawl credits, picture spend, writing spend per week.

## Step 9. Load rehearsal
- Simulated 1,000 feeds on test data only (no production reader data touched, no test accounts or emails).
- Measure: due feeds gathered on time, queue depth, retries, Firecrawl use, picture 429s.

## Rough order and size
```text
0 baseline      ½ day
1 jitter        ½ day   ships alone
2 budget        1 day   ships alone
3 gather queue  4-6 days, behind a switch
4 Firecrawl     1 day + plan decision
5 AI bursts     2 days
6 link safety   2 days
7 policies      1 day
8 caching/cost  2 days
9 rehearsal     1-2 days
```

## Decisions for Adam
- Firecrawl plan tier and monthly spend ceiling (after step 0).
- Whether Gather now should feel instant ("sent, stories arriving") once it runs through the queue.

## Not doing, and why
- Residential proxy: Firecrawl already proxies; revisit only for GB-only sites that can't move to Firecrawl.
- Connection pooling work: the code uses no direct database connections; database size is the real question and step 9 will show it.
