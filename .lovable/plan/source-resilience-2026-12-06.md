# Source resilience

## A. Smoke check finding
The Eastbourne "source credit visible" failure is the check's wording, not a missing credit. The check reads the first page's text for "Source", "Photo", "via", "Read the full" or "More at". The source pill ("Read the full story at …") sits on each story's last slide, and the "Photo:" credit appears only on publisher-photo covers. The 13 new drip stories at the top all have illustrations, so none of those words is on screen at first load. All 8 newest published Eastbourne stories have a source link (hailsham.news, sussexexpress, theargus, bbc, bournefreelive). Fix: the check opens one story's last slide, or looks for the source link element.

## 1. What exists today
```text
Gather: RSS/Atom -> html (fast-track) -> Beautiful Soup -> Firecrawl (on anti-bot)
        -> discovery-fallback (news sitemap, sitemap, JSON-LD) -> ai-scraper-recovery
Memory: scraper_domain_profiles (domain-profiles.ts) = best method per domain
Add:    validate-content-source (has RSS discovery), suggest-content-sources (RSS discovery)
Fix:    validate-and-fix-sources, fix-source-urls, update-source-feed-url (manual / admin)
Retry:  reactivate-and-test-source (manual), auto-deactivate-failing-sources (switches off)
Health: source-health-monitor + sourceHealthRules.ts (healthy / quiet / broken, site vs Curatr)
```
Already self-corrects, within one run: the method ladder, sitemap/JSON-LD fallback, Firecrawl on anti-bot, and domain profile memory.
Doesn't self-correct: nothing re-finds a feed URL when a source breaks; RSS discovery runs only on add; repair tools are manual; auto-deactivate switches sources off without telling the owner; the add flow saves before it proves it can read anything.

Finding: of the six test sources, five are already saved as RSS URLs and are broken (Herald, ESCC, Chamber RSS, BN1, Toy Book, SIBA). So their feeds are blocked or have moved, not missing. Healing has to try the page, the sitemap and Firecrawl, not only RSS.

## 2. Silent self-heal
- New `_shared/sourceHeal.ts` (ingestion module, pure ladder plus one entry point). It runs when health turns a source from healthy to broken, or after 2 failed gathers.
- Order: re-find feed (link rel=alternate, /feed, /rss, /atom.xml) -> news sitemap -> sitemap -> section page with html/Beautiful Soup -> JSON-LD -> Firecrawl once.
- First method that returns 3+ fresh, on-patch items wins. It's saved to the source (feed_url, scraping_method) and to scraper_domain_profiles, logged in source_status_audit.
- Caps: 1 heal per source per day, 3 per week. At most 1 Firecrawl call per heal, and a global daily Firecrawl heal budget. Then it backs off for 7 days.
- Owner is told only when all attempts fail: health state "broken, heal tried". auto-deactivate stops switching off healable sources.

## 3. Test on add
- One read before saving, through the same heal ladder (dry run).
- RSS is checked first and used silently if it gives more or fuller items than the page.
- Three outcomes: "Connected: N stories found" / "Partly: headlines only, stories will link out" / "Can't be read".
- It also looks for listings pages (event dates, ticket or calendar markup): "Looks like a what's-on listing. Add as events?" This covers agendalx.pt and "main listings page" on Whats on Lisbon. Both are news sources today, broken, and one points at an events sitemap. Offer the switch to the owner, never change it automatically.

## 4. Can't-read journey
Panel copy: "We couldn't read [site]. Some publishers block automated reading. It's their choice, not something you did. Here's what you can still do:"
- Find similar sources: one click, runs suggest-content-sources with the site's topic and place, shows picks to add.
- Use their RSS feed: shown only if one was found and it reads.
- Add stories by link: modal as drafted (title, body, buttons Add a story by link · Find similar sources · Got it). It reuses the existing single-URL import into the Story pool.
- Newsletter: later, not now. A per-feed inbound address (Resend inbound to a webhook, signature-checked, parsing an issue into items in the Story pool) is about 3–4 days and 25–35 credits. It needs a DNS setup and new parsing and dedupe work. Separate phase after this one.
The same panel shows on the Sources tab when a source stays broken after self-heal.

## 5. Test cases (current state: all marked broken, Chamber page quiet)
Eastbourne Herald, East Sussex County Council, EB Chamber UnLtd, BN1 Magazine, The Toy Book (Pokémon Junior, customer), SIBA News. Each gets: heal dry run -> outcome -> which method, if any, worked. Lisbon's two listings sources: check that the events suggestion appears.

## 6. Expectation copy
- Add source: "Most sites work. Some publishers block automated reading."
- Features page: "Add almost any news site. Most work straight away. Where a publisher blocks automated reading, you can still add their stories by link."

## 7. Build steps
1. Fix the smoke check wording. Check: Eastbourne 15/15 except the known Lisbon pictures gap. (~1 credit)
2. `sourceHeal.ts` ladder with tests (feed re-discovery, pick-the-best, caps). Check: Deno tests, dry run on the 6 test sources. (~6)
3. Wire heal into source-health-monitor and gathers, save to source and profile, gate auto-deactivate. Check: one broken source heals on a live run; Firecrawl count within cap; smoke, isolation, baselines unchanged. (~5)
4. Test-on-add with three outcomes, RSS-first and listings detection. Check: add flow on the test feed shows the right outcome for Herald, SIBA and agendalx. (~5)
5. Can't-read panel and Add-by-link modal, plus the Sources tab state. Check: open in preview, phone width, console clean. (~4)
6. Expectation copy on add source and features. Check: visual. (~1)
Total about 20–24 credits. Newsletter inbound is a later phase (25–35).
