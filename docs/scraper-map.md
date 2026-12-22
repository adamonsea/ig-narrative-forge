# Scraper map

Read-only map of every function that gathers, reads or extracts. Made 22 Dec 2026. Nothing was changed to make it.
Step 1 only: nothing here is retired until Adam decides.

## How far the records reach

| Record | Covers | Note |
|---|---|---|
| `scrape_runs` (one row per source read) | 30 days | Best record of the news path. Names the route used and routes tried. |
| `api_usage` (paid and metered calls) | 30 days | Only calls that cost or are metered. |
| `source_heal_attempts` | from 6 Dec | Nightly check and repair probe. |
| `articles.import_metadata.extraction_method` | 30 days | Label left by the function that stored the article. |
| `system_logs` | 30 days | Does not record every call. |
| Cron run history | from 15 Dec (7 days) | Older runs are pruned. |
| Edge function invocation logs | about the last 10 minutes through this tool | Too short to prove anything. The Supabase dashboard's per-function Invocations chart holds longer. |

So "no calls in 30 days" cannot be proved from invocation logs here. Where a function is marked "no trace", it means: no caller in code, no scheduled job, and nothing in any 30-day record above.

## The live path today

News: scheduled jobs and manual Gather call `universal-topic-scraper`, which runs the shared gather (`_shared/topicGather.ts`). With more than one source it gives each source its own `universal-scraper` call, which runs the same shared gather. Per source the order is:

1. Fast track, inside the gather (no separate function): RSS, then the page's own links (html), then Arc API for Newsquest-style sites.
2. `beautiful-soup-scraper`, if fast track found too little (skipped in index-only mode).
3. `firecrawl-scraper`, if step 2 was blocked, thin or the source needs JavaScript; or straight after step 1 on a bot block.
4. Sitemap, news sitemap and JSON-LD discovery, then the paid page reader (`ai-extract`), all inside the gather.
5. Nightly `source-health-monitor` probes broken sources and repairs the reading route (`heal:`).

Events: `scrape-whats-on` and its own helper files.

30-day totals from `scrape_runs` (8,528 source reads, last 22 Dec 13:20):

| Route recorded | Reads | Stories stored | Sources |
|---|---|---|---|
| rss | 4,524 | 16,575 | 68 |
| html | 2,160 | 3,785 | 46 |
| fallback, nothing found (tried sitemap, JSON-LD) | 630 | 0 | 15 |
| sitemap / news-sitemap, nothing stored | 679 | 0 | 24 / 6 |
| news-sitemap + paid page reader | 421 | 598 | 7 |
| sitemap + paid page reader | 99 | 59 | 9 |
| heal:rss (repaired route) | 12 | 13 | 5 |

## One line each

Status: A = normal live path. B = fallback only. C = called by something else. D = no caller found.

### News

| Function | Status | Called by | Evidence, last 30 days |
|---|---|---|---|
| `universal-topic-scraper` | A | `automated-scheduler` (02:00, 06:00, 18:00), `daily-content-monitor` (every 4h), `universal-topic-automation` (hourly and 2-hourly), manual Gather, feed setup, `keyword-rescan-trigger`, `manual-topic-scrape` | 8,528 source reads, last 22 Dec. Cron: 22 scheduler runs and 45 monitor runs in 7 days. |
| `universal-scraper` | A, plus an old branch | Per-source worker for the gather above. Old single-source branch still reachable from the Sources screen (`UnifiedSourceManager`, `SourceManager`) and `fix-source-urls`. | Shares the 8,528 reads. The old branch leaves no record of its own, so its use cannot be separated. |
| Fast track, discovery fallback, page reader, link and body rules (`_shared/fast-track-scraper.ts`, `discovery-fallback.ts`, `ai-page-extractor.ts`, `articleLinks.ts`, `articleBody.ts`) | A | Inside the gather, not separate functions | Page reader: 279 metered calls since 18 Dec, 5.61 credits, last 22 Dec. |
| `beautiful-soup-scraper` | B, step 2 | The gather; also the old `universal-scraper` fallback list (first), `content-extractor-multi-tenant`, `intelligent-scraper` | Tried in 61 source reads, last 19 Dec 06:21. 65 articles carry its label (`html`), last 19 Dec 06:21. |
| `firecrawl-scraper` | B, step 3 | The gather only | 106 paid reads 22 Nov to 6 Dec, none since. Listed as tried in 61 reads, last 19 Dec. |
| `ai-scraper-recovery` | B, old branch only | Old `universal-scraper` branch (when over 80% of pages are invalid, and last in its fallback list), `intelligent-scraper` | No trace. No article carries its label. |
| `screenshot-ai-scraper` | B, old branch only | Old `universal-scraper` fallback list (second), `content-extractor-multi-tenant` | 180 calls since 3 Dec, all refused at the door. No article carries its label. See Surprises. |
| `source-health-monitor` | C, cron daily 07:00 | Scheduled job | 73 probe attempts since 6 Dec, last 22 Dec. |
| `validate-content-source` | C, Add source check | Sources screen, source check server call, ChatGPT/Claude source tool | 3 metered discovery calls, 22 Dec. |
| `daily-content-monitor`, `automated-scheduler`, `universal-topic-automation` | C, cron | Scheduled jobs; they start gathers, they do not read pages | Running on schedule. |
| `keyword-rescan-trigger` | D in code | Calls the main gather; nothing calls it | No trace. |
| `manual-topic-scrape` | D in code | Only the customer-separation check | No trace beyond the check. |
| `content-extractor` | C | `ArticlePipelinePanel` (old pipeline screen), `content-extractor-multi-tenant` | No trace. |
| `content-extractor-multi-tenant` | D chain | Only `unified-scraper` | No trace. |
| `discover-article-urls` | D chain | Only `unified-scraper` | No trace. |
| `unified-scraper` | D | Nothing | No trace. |
| `hybrid-scraper` | D | Nothing (one old migration names it; no job today) | No trace. |
| `intelligent-scraper` | D chain | Only `hybrid-scraper` | No trace. |
| `topic-aware-scraper` | D in code | Archived test functions only | One log line: "Topic-aware scraping completed for Eastbourne Briefing", 1 Dec 11:09. Caller unknown. |
| `multi-tenant-scraper` | D | Only the customer-separation check | No trace. |
| `duplicate-prevention-scraper` | D | Nothing | No trace. |
| `newsquest-arc-scraper` | D | Nothing. Arc sites are read inside fast track. | No trace. |
| `enhanced-source-validator` | D | Nothing | No trace. |
| `source-link-validator` | D | Nothing | No trace. |
| `validate-and-fix-sources` | D | Nothing | No trace. |
| `fix-source-urls` | D | Nothing | No trace. |
| `re-extract-articles` | D | A screen component that is not mounted anywhere | No trace. |
| `scrape-monitor` | D | A screen component that is not mounted anywhere | No trace. |

Only one `firecrawl-*` function exists: `firecrawl-scraper`. There is no `screenshot-ai-scraper-debug` function.

### Events

| Function | Status | Called by | Evidence |
|---|---|---|---|
| `scrape-whats-on` and its helpers (`readers/` calendar feed, ticket shop, what's-on page; `read`, `find`, `extract`, `detailPage`, `relevance`, `locality`, `firecrawl`, `textReader`, `categoryCheck`) | A | Cron 06:15 and 17:15, manual Gather, feed setup, Desk and Sources event actions, ChatGPT/Claude tools | 15 cron runs in 7 days. 515 metered reading calls since 18 Dec (131 were test runs). 18 paid page fetches since 21 Dec. |
| `ingest-chamber-events` | C, cron every 4h | Scheduled job | 45 runs in 7 days, last 22 Dec 12:30. |

### Not scrapers, listed so nothing is missed

`extract-content-from-upload` (Add story from a file, in use), `uk-parliament-collector` and `fetch-current-mps` (parliament screens), `rss-feed` (output), `discover-taxonomy`, `suggest-content-sources`, source housekeeping (`update-source-*`, `sync-topic-source-feed-urls`, `auto-deactivate-failing-sources`, `deactivate-sources`, `reactivate-sources`, `cleanup-stale-source-errors`, `source-health-alerts`). YouTube and Bluesky reading lives in the app server, not in these functions.

## Fallbacks: how often they rescued a source

| Fallback | Rescues recorded in 30 days | Sources |
|---|---|---|
| Sitemap or news sitemap + paid page reader (in the gather) | 317 reads stored 657 stories | 16 sources. The strongest fallback by far. |
| Nightly repair probe | 34 successful attempts found a working route; 12 repaired reads stored 13 stories | Named in the run records: hailsham.news, agendalx.pt, protzonbeer.co.uk, gonintendo.com, boakandbailey.com. |
| Paid page read inside the repair probe | 6 partial reads on 3 sources; 28 attempts on 11 sources still unreadable | 34 paid reads since 6 Dec. |
| `beautiful-soup-scraper` | Unclear. Run records show 0 stories stored by it (the 6 stories in those 61 reads came from the sitemap step). But 65 articles carry its label, last 19 Dec. | Articles have no source recorded; one sample is boakandbailey.com. Not tried since 19 Dec. |
| `firecrawl-scraper` | 0 stories recorded | 106 paid reads to 6 Dec, none since. |
| `screenshot-ai-scraper` | 0 | None. |
| `ai-scraper-recovery` | 0 | None. |

## Surprises

1. `screenshot-ai-scraper-debug` is not a function. It is the label `screenshot-ai-scraper` writes to the log when it starts. The 360 rows are 180 calls, two rows each, since 3 Dec. Every one stops at the first step and reads nothing. The caller is our own customer-separation check (`scripts/smoke/tenant_isolation.py`), which pokes the function to prove it refuses strangers. The times are irregular and match check runs, for example 14:10 today. No job calls it and it has stored no article.
2. The old `universal-scraper` branch is still wired to the Sources screen and still has its own fallback list (beautiful soup, screenshot, recovery). It leaves no record, so its real use is unknown.
3. `topic-aware-scraper` has no caller in code but logged one finished Eastbourne run on 1 Dec.
4. `firecrawl-scraper` stopped being billed on 6 Dec, the day the repair probe began, though run records list it as tried until 19 Dec.
5. Two beautiful-soup-labelled articles have bsky.app links. These look like the Bluesky links pasted into Add source before it recognised them.
6. 1,309 reads a month end with sitemap discovery finding nothing. Not a retirement question, but it is where wasted effort sits.

## Three lists

### Safe to retire (no caller, no job, no trace in any 30-day record)

`unified-scraper`, `content-extractor-multi-tenant`, `discover-article-urls`, `hybrid-scraper`, `intelligent-scraper`, `duplicate-prevention-scraper`, `newsquest-arc-scraper`, `enhanced-source-validator`, `source-link-validator`, `validate-and-fix-sources`, `fix-source-urls`, `re-extract-articles`, `scrape-monitor`.

Caveat: this rests on code, jobs and the function's own records. Before removal, confirm each one's Invocations chart in the Supabase dashboard is flat for 30 days.

### Keep

`universal-topic-scraper`, `universal-scraper` (the gather worker), all shared gather code (fast track, discovery fallback, page reader, link and body rules, repair probe), `source-health-monitor`, `validate-content-source`, `scrape-whats-on` and all its helpers, `ingest-chamber-events`, `daily-content-monitor`, `automated-scheduler`, `universal-topic-automation`, `extract-content-from-upload`.

### Needs Adam's decision

- `beautiful-soup-scraper`: step 2 of the live path, last tried 19 Dec, rescue record unclear. Keep until its rescues are measured properly.
- `firecrawl-scraper`: step 3 of the live path, no paid reads since 6 Dec, no stories recorded. The repair probe now does this job.
- `screenshot-ai-scraper` and `ai-scraper-recovery`: reachable only through the old `universal-scraper` branch. No rescue on record.
- The old single-source branch of `universal-scraper`, including the Sources screen buttons that call it.
- `topic-aware-scraper`: no caller, but one run on 1 Dec.
- `content-extractor`: one old pipeline screen calls it.
- `manual-topic-scrape`, `multi-tenant-scraper`, `keyword-rescan-trigger`: only the separation check or nothing calls them.

## Suggested step 2 (not done)

Add a one-line call record to the "needs decision" functions and the old branch for two weeks, then retire on evidence.
