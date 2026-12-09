# Event pictures and short descriptions for Whats on Lisbon

## Goal
Mike's events on Whats on Lisbon show the source's own picture and a short description whenever agendalx.pt or casa-capitao.com publish them. Out of scope: news stories, new event layouts, writing descriptions ourselves.

How we'll know: the Lisbon feed's What's on cards show pictures and descriptions for events whose source page has them; events without them look as they do now.

## What we found
- Curatr can already store, show and credit event pictures and descriptions. Ticket shops and calendar feeds use this today.
- Whats on Lisbon: 46 live upcoming events (36 agendalx.pt, 10 casa-capitao.com). None has a picture or a description. The feed's "use publisher photos" switch is on.
- So the gap is in how those two sites are read, not in the feed or the setting. The exact cause is not yet confirmed.

## Steps
1. Confirm the cause. Read one listing page and one event page from each site and see which reading route they take and where the picture and description sit (page data, a feed, or plain page text).
2. Fix only that route. Likely options: take the picture and description from the event page we already open for full text, or from the page data the listing already provides. Respect robots.txt; no paid page reads unless the normal route already uses them.
3. Keep the existing rules: pictures are Curatr's own stored copies, always credited; descriptions are the source's own words, cut at whole sentences, never rewritten; owner edits win.
4. Run one gather for both Lisbon sources, then check the feed shows pictures and descriptions.
5. Update the November What's-on rule in project memory: events may now carry the source's picture and short description when the source provides them.

## Checks
- Tests for the new reading, using saved copies of each site's pages.
- Feed smoke, tenant isolation, Eastbourne and Lisbon baseline.
- Before and after counts of Lisbon events with pictures and descriptions.

## Technical details
- Code: `supabase/functions/scrape-whats-on/` readers (`whatsOnPage.ts`, `pageData.ts`, `detailPage.ts`, `extract.ts`) and `eventImage.ts` / `eventPhotos.ts`.
- Descriptions pass through `completeDescription()`; photos through `eventPhotoUrl()`.
- Works for every feed; nothing specific to Lisbon in code.
- Estimate: 3–6 credits.
