# Owned content: impact audit (planning only)

Read-only, 3 Dec. Note: `.lovable/plan/owned-content-estimate.md` was referenced but is not on disk; figures below are re-based on today's actual spend instead.

## Own content contract (every phase keeps these)

1. Own is a flag on a source (`content_sources.is_own`), one client per feed. An item is Own only because its source is.
2. Own items live in `library_items` until published. They enter `stories` only at publish, with `stories.origin = 'own'` (default `'news'`). Nothing else in `stories` changes shape.
3. Public content only: we read what the client already publishes, from their own verified domain. No uploads, no private text.
4. Never summarised by default. Headline, standfirst, the client's own picture with credit, link home. No illustration when a picture exists; never charged.
5. Never in `shared_article_content`. Own text is feed-scoped, so it can never be shared or overwritten by another feed's gather.
6. The place/relevance gate is skipped only for the source's own verified domain (the 1 Dec trust rule).
7. Every new table: feed_id, RLS, guarded RPCs, `requireFeedCaller`; in the two-owner test from day one.
8. Every phase has one switch. Off = product exactly as today. Migrations additive only; no data deleted.
9. Readers count once: Own reads go through `topic_reader_metrics` like any story; no separate figures.
10. Feeds without Own sources, manual queue or picture cards see zero behaviour change.

## 1. Consumer table

| Place | Reads | Own changes | Risk |
|---|---|---|---|
| Public feed RPCs (`get_public_topic_feed`, `get_topic_stories_with_keywords`) | stories, slides | Small: return `origin`, picture fields. Paging/order untouched | Med: first-card speed; one extra column only |
| Feed card render (`prepareStorySlides`, slide fit) | slides | Needs work: picture story card + adaptive chooser | Med: card positions; use `feedCardPositions.ts` |
| Play / Sift / Story page | stories | Small: fall back to news card | Low |
| Widgets (`widget-feed-data`) | stories | Small: pass `origin`; picture card later | Low |
| RSS (`rss-feed`) | stories | Small: enclosure rule allows credited client photo for Own only | Low: keep "no uncredited photos" |
| Email briefings (`send-email-newsletter`, roundups) | stories, topic_articles | Nothing in MVP (Own rules after MVP); exclude or treat as story | Low |
| Feed API (`/api/public/feed-api/v1`) | events only today | Nothing | None |
| MCP feed (`mcp-feed`) | stories | Small: label Own, link home | Low |
| Studio MCP (`src/lib/mcp/tools/*`) | stories, content_sources | Small: `update-sources` can set Own | Low |
| Readership / dashboard card | `topic_reader_metrics` blocks | Nothing; Own split later | None |
| Autopilot / `auto-simplify-queue` | topic_articles, shared content | Needs guard: skip Own (no summary) | Med: must not summarise Own |
| `queue-processor` / `enhanced-content-generator` | queue, topic_articles, shared | Needs guard: Own never queued for writing | Med |
| `drip-feed-scheduler` / `publish-ready-stories` / `dripSchedule.ts` | stories | Needs work: manual order + pin on publish (section 3) | Med: release timing |
| `story-illustrator`, batch poller, `illustrateOnPublish`, `needsPublishIllustration` | stories | Small: skip when Own has picture | Low; saves credits |
| Billing meter (`allowance.ts`) | usage | Nothing (no AI, no charge) | None |
| Health (`feed_health`, `health-check`, `source-health-monitor`) | stories, sources | Small: Own source counted as a source; "no new stories" alert tolerant of low-volume blogs | Low |
| Theme cards / tagging (`taxonomy.ts`) | events (stories later) | Small: tag library items with `tagItems` (Phase 2) | Low |
| Scrapers (`universal-topic-scraper`, `storeArticles`, `lookout.ts`) | content_sources, topic_articles | Needs work: Own source routes to `library_items`, not topic_articles | Med: isolate as its own path, `mapIsolated` |
| Add story / `promote-topic-article` | topic_articles, shared | Small: link matching an Own source becomes a library item | Low |
| Duplicates / dedupe / expire-stale-arrivals | stories, topic_articles | Small: never dedupe Own against news; never expire library items | Low |
| Sources UI (`UnifiedSourceManager`) | content_sources | Small: one "Own" switch | Low |
| Desk (`useMultiTenantTopicPipeline`, pools, `PublishedStoriesList`) | stories, topic_articles | Needs work: library items in pool; queue controls | Med |

## 2. Data shape

Recommend `library_items` (feed_id, source_id, url, title, standfirst, picture_url, picture_credit, kind, published_on, tags, status, story_id) entering `stories` only at publish with one `origin` flag.

Why: the 30+ consumers above only ever see a normal story plus a flag, so nothing breaks while the Library grows (backfill could be thousands of rows that must never reach feed RPCs, dedupe, expire jobs or Autopilot). It keeps client text out of `shared_article_content` (contract 5), makes pairing a simple table join later, and undo is "stop publishing from library".

## 3. Queue control

- Add `stories.queue_rank` (nullable) and `stories.pin_on_publish_hours` (nullable). Both null = today's behaviour.
- `planDripReleases` takes ranked stories first (by rank), then the rest by today's order. Slots and pace unchanged; only which story fills a slot.
- On release, `publish-ready-stories` calls the existing `set_story_pin` when `pin_on_publish_hours` is set (24/48/168).
- `queue-processor` is untouched (writing, not release).
- Reorder in the Queued list writes ranks via one guarded RPC. Tests added in `dripSchedule.test.ts`: no ranks = identical plan.

## 4. Switches and undo

| Phase | Switch | Undo |
|---|---|---|
| 1 Connect + picture card | `FEATURES.ownContent` + per-source Own switch; Look lean per feed | Flag off: Own sources gather as normal news; published Own stories render as news cards |
| Queue control | per-feed, appears only once a rank is set | Clear ranks/pins: plan as today |
| 2 Back catalogue | `FEATURES.ownLibraryBackfill` | Stop job; items stay unpublished |
| 3 Pairing | `FEATURES.ownPairing` | Suggestions hidden; nothing auto-published |
| 4 Packages | per-feed mix ratio (0 = off) | Ratio 0 |
| 5 Prompts | after webhook; per-feed | Off |

All migrations add columns/tables only.

## 5. Separation

Not covered today: `library_items` and pairings don't exist; `is_own` isn't checked. Add to `tenant_isolation.sql` / `.py`:
- Owner B cannot read, mark Own, or publish owner A's Own source or library items.
- An Own source's domain trust never applies to another feed.
- Library RPCs refuse other feeds; pairing suggestions only join items of the same feed.
- Static check: new functions declare access (existing rule).

## 6. Revised estimate (credits only)

Benchmarks today: separation build ~22 credits (~40 functions + 8 fixes, mostly mechanical), follow-up ~4.4 (9 functions + cron). Owned content is new UI and new data, so heavier per item.

| Phase | Credits |
|---|---|
| 1 Connect site, Own switch, library_items, scraper route, guards in Autopilot/writer/illustrator | 12–18 |
| 1b Picture story card + adaptive chooser + Look lean + Desk override | 10–15 |
| Queue control (rank, pin on publish, tests) | 5–8 |
| 2 Back catalogue (sitemap backfill, progress line, tagging) | 10–14 |
| 3 Pairing on the Desk (match, amber moment, compare drawer, Your work pool) | 18–25 |
| 4 Reader packages (paired card, mix ratio, widgets/RSS) | 12–18 |
| 5 Prompts and trends (after webhook) | 8–12 |
| Separation test additions (spread across phases) | 2–3 |
| Total | 77–113 |

MVP (Phase 1 + 1b + queue control + Phase 3 with 10–15 items added by hand through the Own source, no backfill): 45–65 credits.

## Open questions
1. Should the Own feed's articles still appear in the Story pool for approval, or go straight to the Library list?
2. Is "one client per feed" a hard limit (one Own domain), or can a client have several sites?
