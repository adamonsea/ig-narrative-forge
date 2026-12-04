# Owned content MVP (stage 1), planning only

Replaces the wider owned-content plan for now. To be saved as `.lovable/plan/owned-content-mvp.md` on approval (plan mode can only write this file). Roadmap entry added at build start for the same reason.

Rule above all: nothing about any existing feed changes. Every change sits behind "is this source/story Own?"; when no, the exact existing path runs.

## a) Data shape (lightest safe option)

No `library_items` yet. Additive columns only:
- `content_sources.is_own boolean default false`, `content_sources.own_mode text default 'as_written'` ('as_written' | 'summarise'). New `scraping_config.own_path` = the address the owner gave.
- `topic_articles.is_own boolean default false`, `topic_articles.own_mode text null` (per-story override, copied from source on arrival).
- `stories.is_own boolean default false`, `stories.own_mode text null`.

Own text is stored on the feed's own `topic_articles` row (its existing per-feed content columns), never in `shared_article_content`. What it is protected from, and where:

| Job | Guard |
|---|---|
| Autopilot / `auto-simplify-queue` (selects `processing_status='new'`) | add `.eq('is_own', false)` |
| Writer queue (`queue-processor`, `enhanced-content-generator`) | refuse enqueue when `is_own` and mode = as_written |
| `expire-stale-arrivals` (`processing_status='new'`) | add `.eq('is_own', false)` |
| Duplicate checks (`detect_article_duplicates`, dedupe, title-similarity) | skip when either side is Own |
| Shared store (`multi-tenant-database-operations.ts` storeArticles) | Own branch writes feed row only |
| `publish-ready-stories` auto-publish | skip `is_own` unless a person approved (`approved_by` set) |

Why not a table now: same safety via a handful of `is_own` guards, no new Desk list, no new RPCs for readers; a table adds a second pipeline to keep isolated. Library comes with the back catalogue stage.

## b) Approve as written

New guarded RPC `publish_own_as_written(topic_article_id)` (`can_manage_topic`): creates the story and slides directly, no writer.
- Slide 1: client's headline. Slide 2: first paragraph/snippet (trimmed to the card fit, cut at a sentence). Last slide: "Read the full piece" link home.
- Picture = client's picture with credit (`photoCredit.ts`); `skip_auto_illustration = true`, so no credit spent.
- No AI-assisted tag (tag only when `own_mode='summarise'`).
- Summarise mode: today's normal approve path unchanged, plus kept picture/credit and link.
- `prepareStorySlides()` renders it unchanged; `stories.is_own` adds the label only.

## c) Thin RSS

At arrival, Own only: if RSS has no picture or the snippet ends mid-sentence or is under ~40 words, fetch the article page once via `fetchPublicHtml` and read `og:image` and the first body paragraph (`articleBodyText`). Still nothing: news card with the feed's normal no-picture treatment; owner can add one on the Desk. Never draws a picture automatically.

## Own source scope

Only links under `own_path` are kept (prefix match on same host), checked in the scraper before storing. Trust: `arrivalRule` already trusts same-site articles; Own sets `trusted` for that source only. Note: there is no `sourceTrust.ts` in the code; the broad-site rule lives in `lookout.ts` (`lookoutByDefault`). Own bypasses only the "national = untrusted" part, for its own host; the place/Lookout gate is unchanged.

## d) Other places that could change

- Desk pool: Own items get an "Own" label and tint (new token added on /design first).
- Feed card: "From [source]" label in accent, from `feedBrandPalette()`; only when `is_own`. Feed RPCs gain `is_own` in output only (no signature or order change). First-card speed: one boolean column, checked in baseline.
- Health: Own sources excluded from "no new stories" alerts (`source-health-monitor`, `feed_health`); low-volume blogs never flag.
- Illustrator/batch poller: already skipped via `skip_auto_illustration`.
- RSS/widgets/MCP/email: Own stories flow as normal stories; credited client photo allowed in RSS only for Own.
- Readership: unchanged, Own reads count as reads.
- Flag off: scraper ignores `is_own`, everything gathers and renders as today.

## Safety rules for the build

- Guard at every point listed above; non-Own path byte-identical.
- Migrations additive only; no change to existing columns, defaults, RPC signatures.
- Baseline before step 1: `feed_smoke.py`, `tenant_isolation.sql/.py`, separation sweep, first page of Eastbourne and Lisbon public feeds (ids and order) and first-card time. Rerun after every step; stop and report any difference.
- Test only on one new non-public test feed (owned by Adam), one Own source. No Own on Eastbourne, Lisbon or any customer feed.
- No frontend publish; Adam publishes after his signed-in check.
- Undo: `FEATURES.ownContent = false`.

## e) Steps, each with its check

1. Baseline capture, saved to `scripts/smoke/baselines/`. Check: files written.
2. Migration (columns) + flag off. Check: baseline identical.
3. Scraper: Own scope, trust, thin-RSS fetch, feed-row-only store. Check: test feed gathers only `own_path` articles; shared store untouched; baseline identical.
4. Guards in Autopilot, writer, expire, dedupe, auto-publish. Check: unit tests per guard; Own row survives a run of each job on the test feed; baseline identical.
5. `publish_own_as_written` RPC + Summarise path. Check: approved item has 3 slides, client picture/credit, link home, no tag, no credit used.
6. Desk label + per-story mode switch; Sources Own switch and mode. Check: browser on test feed; Desk on Eastbourne unchanged.
7. Feed "From [source]" label. Check: test feed shows it; Eastbourne/Lisbon feed output and timing identical.
8. Health exclusion. Check: Own source not flagged.
9. Separation test additions: owner B cannot read/set Own or publish A's Own item; Own trust never applies to another feed; new RPC refuses other feeds. Check: all pass.

## f) Estimate

18–26 credits.
