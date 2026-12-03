# Customer separation audit (before any paying customer)

Read-only audit, 3 Dec. Code read in full for edge functions; database queried read-only. Owned-content estimate parked in `.lovable/plan/owned-content-estimate.md`.

## Headline
- No customer's data has crossed to another customer so far: 0 cross-owner stories, sources or shared articles (verified by query).
- But many background functions can be called by anyone on the internet with a feed or source id and no check. Nobody has used this yet as far as the data shows, but it must be closed before a paying customer. This is the main finding.
- Today there are only 3 owners; 11 of 13 active feeds are yours, so real risk is low now and rises with the first customer.

## 1. 1 Dec scraper fix
- Per-source isolation (`mapIsolated`, `_shared/sourceIsolation.ts`) is wired into `universal-topic-scraper` and committed (`541fae7d`); the function was deployed then. Verified in code, not by a fresh live gather.
- 30-day wrong-source check, re-run now (article domain not matching source domain):
  - Eastbourne Briefing 72 (33 processed), Brighton List 47 (3), Original Gravity Dispatch 31 (28), Pokémon Junior 27 (17), Commercial safety at sea 9 (0).
  - Cross-owner: 0. Source links across owners (all time): 0. Shared articles used by two owners: 0.
  - Note: domain mismatch also catches legitimate aggregator/RSS sources (Google News, Bylines links), so these counts overstate real misfiling. Original Gravity and Pokémon were not in the 1 Dec audit; worth a closer look.
- "Bbc" source: created 1 Dec 09:30 through the Sources add flow on Eastbourne, `source_type national`, still active, `is_whitelisted true`, 1,611 articles counted. Who clicked it cannot be told: no actor is recorded. National-as-local: now defaults to Lookout so stories must name a patch place; `is_whitelisted true` should be checked so it doesn't bypass that.

## 2. Gaps you spotted
a) Region fallback in `universal-scraper` (no topic_id → any regional topic in that region, no owner check): still live code, still callable from `SourceManager`, `UnifiedSourceManager` and `intelligent-scraper`. Sources with no topic_id today: 0. So not happening now, but one global source would trigger it. Confirmed risk, currently dormant.
b) `universal-scraper`, `beautiful-soup-scraper`, `screenshot-ai-scraper`, `firecrawl-scraper`: no caller check, `verify_jwt=false`. Anyone can call them. `ai-scraper-recovery` is guarded (system or admin). Confirmed.
c) Shared article text: holds only source facts (url, title, body, author, date, image, credit, domain). No owner-specific data. Add story is copy-on-write and never overwrites. Owner edits change slides, not shared text. But scrapers and `re-extract-articles` overwrite the shared row by URL, so one feed's gather can change the source text another feed later writes from. Low risk (it is the same public article), no leakage of private data.
d) About 40 other functions take a topic/source/story id with no owner check. Worst:
- Write/delete another feed's data anonymously: `deactivate-sources`, `reactivate-sources`, `clear-sentiment-keywords`, `sentiment-detector`, `uk-parliament-collector`, `auto-detect-regional-mps`, `auto-recover-stuck-stories`, `duplicate-detector`, `multi-tenant-scraper` (insert articles into any feed), `enhanced-content-generator` (rewrite any story's slides), `generate-*-roundup`, `generate-quiz-questions`, card generators.
- Signed-in but no ownership: `reset-topic-swipes` (deletes every reader's swipes for a feed), `expire-stale-arrivals`, `reactivate-and-test-source`, `animate-illustration` (any account can change another's story).
- Forged-token bypass: `auto-simplify-queue`, `topic-automation-monitor`, `reddit-community-scheduler` read the role from an unverified token.
- Private feed leaks: `rss-feed` and `mcp-feed` (no-key mode) don't check the feed is public; `seo-page`/`share-page` serve any story to anything claiming to be a crawler; `topic-manifest` shows a private feed's name/branding.
- Quota/cost burn: every scraper and generator above.

## 3. Step by step, two owners in one town

| Step | How it's enforced | Verified | Risk |
|---|---|---|---|
| Gather | Sources owned per feed; isolation per source; but scraper functions open to anyone, region fallback | yes | high |
| Arrival/storage | topic_articles per feed; shared text by URL | yes (0 crossings) | low |
| Story/Event pool | RLS on topic_articles/stories/events; Desk RPCs guarded | partly (RLS read, not tested as 2nd owner) | low |
| Writing and pictures | `story-illustrator` uses requireTopicManager; `enhanced-content-generator` open | yes | high |
| Live now / publish | Owner RPCs guarded; `auto-recover-stuck-stories` open | yes | medium |
| Public feed, Play/Sift | `get_public_topic_feed` public+active only; keyword RPC uses `reader_can_access_feed` | yes | none |
| Widgets | public, not archived, Pro, scoped to topic | yes | none |
| Email and subscribers | sending owner/service only; signup table closed to apps; roundup generation open | yes | medium |
| RSS | active+enabled+Pro, no public check | yes | medium |
| Feed API | hashed token, token-topic match, rate limit | yes | none |
| Webhook (outbound) | not built yet | n/a | n/a |
| ChatGPT/Claude (MCP) | key mode safe; no-key mode ignores private | yes | medium |
| Readership stats | guarded SECURITY DEFINER (`can_view_topic_stats`) per AGENTS.md | code yes, not tested as 2nd owner | low |
| Billing/usage | credits RLS own only; `deduct_user_credits` callable by any signed-in user for their own balance, no positive-amount check | yes | medium (a negative amount may add credits; must test) |

## 4. Fixes, in priority order
Credit basis: the 1 Dec work guarding owner-callable functions (`ed60631f`) and the group-art 403 fix were ~3–6 credits per batch of a dozen functions; the 1 Dec isolation work was ~8.

1. Lock all background-only functions (scrapers, generators, collectors, maintenance) to system calls only: one shared check, applied to ~35 functions, redeploy. 10–15 credits.
2. Owner-callable functions: add requireTopicManager to `reset-topic-swipes`, `expire-stale-arrivals`, `reactivate-and-test-source`, `animate-illustration`, `deactivate/reactivate-sources`, `manual-topic-scrape`. 4–6 credits.
3. Replace decoded-role checks with real verification in the 3 forged-token functions. 2–3 credits.
4. `deduct_user_credits`: system-only, reject non-positive amounts. 1–2 credits.
5. Private feeds: RSS, MCP no-key, seo-page, share-page, topic-manifest must require public and published. 3–5 credits.
6. Remove the region fallback; a source with no feed is skipped. Clear `is_whitelisted` on national sources. 2–3 credits.
7. Shared text: stop gathers overwriting an existing shared row's body (refresh only last_seen). 2–3 credits.
8. Record who added each source (actor + time). 2–3 credits.
Total about 26–40 credits.

## Test plan
- Two zztest_ owner accounts need real sign-ins. Per project rules, no made-up addresses: needs two real inboxes from you, or I simulate both owners with SQL JWT claims (no accounts, no emails).
- Both get a feed in the same test town with one shared source URL and one private source each.
- Automated check (`scripts/smoke/tenant_isolation.py`, added to the after-change test beside `feed_smoke.py`):
  - SQL as owner A: cannot read or change B's sources, pool, stories, events, subscribers, stats, credits.
  - Every edge function: call anonymously and as A against B's ids; expect refusal. A list of all functions with an expected result, so a new unguarded function fails the test.
  - Gather both feeds; assert no topic_articles row of A points at B's source and the 30-day cross-owner query returns 0.
  - Public surfaces with B private: feed, RSS, MCP, widget, share, manifest return nothing.
  - Clean up only zztest_ rows.
- Estimate: 6–10 credits.

## Open questions
1. Two real test inboxes, or SQL-simulated owners only?
2. Should team members (`topic_memberships`) count as managers? Today the shared check only accepts the creator or an admin.
3. OK to make RSS and ChatGPT/Claude access require the feed to be public?
