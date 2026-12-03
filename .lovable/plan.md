# Owned content stream: size and credit estimate

Estimates only. No code changes. Credits assume a Lovable build turn costs roughly what Phases 1–4 of theme cards did (5–17 credits per phase actual).

## Phase 1 — Connect your site
Reuse: source add flow and link detection (validate-content-source, discover-article-urls with RSS/sitemap discovery), universal-topic-scraper, `_shared/articleBody.ts` (clean body), `_shared/lookout.ts` domain-scoped trust, `_shared/sourceIsolation.ts`, photo credit (`photoCredit.ts`), `prepareStorySlides()`, story card frame and swipe.
New:
- `content_sources.is_own` (+ verified domain) and `stories.origin` ('news' | 'own')
- Own path in writer: skip summarising, keep headline, standfirst, lead picture, link home; skip illustration when a picture exists
- Optional section filter on the source
- Picture story card (shares news card frame)
- Adaptive card picker (pure rules in `src/lib`, tested) + feed lean in Settings > Look + Desk drawer override
Effort: 4–5 days. Credits: 25–40.
Risks: a second card type in the feed card path can slow first card if not lazy; Own trust must stay on the verified domain only or off-patch stories return.

## Phase 2 — Back catalogue
Reuse: sitemap discovery, `_shared/taxonomy.ts` tagger, job_runs / scrape_jobs for background progress, Desk alert line pattern.
New:
- `library_items` table (feed, kind, origin, date, tags, picture, link) with guarded RPCs and grants
- One-off backfill job, batched, resumable
- Desk progress line; minimal Library list in Settings or Desk
Effort: 3–4 days. Credits: 20–30.
Risks: large sitemaps hitting server time limits and scrape allowance; tagging cost per item; must never write into stories or the live feed.

## Phase 3 — Pairing on the Desk
Reuse: DuplicateCompareDrawer, amber pinned pattern from Event pool, DeskCard, WorkspaceDrawer, `pickClusterSuggestions` overlap logic, flow-draw motion, `get_topic_readership` for engaged reads.
New:
- Matcher in `_shared` (2+ shared tags or 1 strong entity), run after gather
- `library_pairings` table (suggested / paired / dismissed) + `pairing_tag_weights`
- "From your archive" amber moment, compare drawer actions Pair / Publish alone / Dismiss
- "Your work" pool (fourth phone tab) with value line from first-party figures only (new outbound-click kind for owner site visits)
- Flow lines (placeholder until bespoke animation)
Effort: 5–6 days. Credits: 35–50.
Risks: Desk crowding and slower Desk load (one more pool query; fold into existing calls); noisy matches with thin tags; strong-entity detection is new tagging work.

## Phase 4 — Reader packages
Reuse: `feedCardPositions.ts`, WhatsOnCard/theme card patterns, briefing email builder, widget and RSS renderers, `feedBrandPalette()`.
New:
- Paired package card; Own mix ratio in Settings > Coverage with placement rule
- "From the archive" email slot; Own/paired output in widgets and RSS
Effort: 3–4 days. Credits: 20–30.
Risks: position drift and gaps in paged feed; extra joins in `get_public_topic_feed` slowing first card.

## Phase 5 — Prompts and trends
Reuse: theme cluster wake logic (`eventThemes.ts`), email sending.
New: outbound webhook (not found in the project yet, so a prerequisite build of its own, ~2 days / 10–15 credits), prompt payloads, cluster-wake archive set offer.
Effort: 2–3 days after the webhook. Credits: 15–20.
Risks: low for the feed; webhook needs signing and retries.

## Total
About 17–22 days, 115–170 credits (plus 10–15 for the webhook).

## Cheaper MVP (Phases 1 + 3, 10–15 hand-added pieces)
- Drop RSS/sitemap discovery and backfill: owner adds pieces by link into the Library (one form, reuse articleBody). Saves most of Phase 2.
- Ship picture story card without the adaptive picker, Look lean and drawer override (Own = picture card when it has a picture). Saves 8–12 credits.
- Pairing on tags only (2+ shared); skip strong entities and tag weights for now.
- Value line: pieces back in play and engaged reads only; owner-site visits later.
- Flow lines wait for the bespoke animation.
- Paired items publish as two normal cards next to each other rather than a package card.
MVP estimate: 8–10 days, 50–70 credits.

## Open questions
1. Is "Own" a property of a source (verified domain) or of each item? How is a domain verified: owner's word, a meta tag, or domain match with their account email?
2. Client content: one feed with several Own domains, or a separate feed per client?
3. Does an Own item go live on its own, or only via Desk approval / Autopilot like news?
4. Picture rights: is the owner's lead picture always cleared for reuse in feed, email and social packs?
5. Should Own items carry the "AI-assisted summary" tag ever? (Not summarised, so assume no.)
6. Confirm the publisher-owned content length policy stays separate from adaptive summary length.
7. Dependencies: scraper isolation is committed; theme cards Phase 4 is built but unpublished. Publish first?
