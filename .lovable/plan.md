# Gather "regression since 7 Dec": findings and fix plan

## What the evidence shows
There is no single gather change that stopped these four. The "7 Dec" in the report comes from the health check itself, not from the sources.

1. The date is a marker, not a cause. The health check keeps a hand-written list of gather change dates (6 Dec, 7 Dec 15:00, 13 Dec). Any source whose last arrival falls shortly before a marker and has gone quiet since is labelled "Curatr bug: … gather change on <marker>". It shows timing, not cause.

2. bbc.co.uk on Eastbourne Briefing is switched off for that feed. Its link to the feed is set to inactive. Last story 7 Dec 13:20, last read 7 Dec 16:41. At 16:57 that day the change "Stop gathering sources for unavailable feeds" started refusing sources whose link to the feed is off. So the gate is doing its job. The health check is wrong to call it a bug, because it still checks sources that are switched off. What I cannot see yet is who or what switched the link off, or when. No record keeps link changes.

3. The three Original Gravity Dispatch sources (Morning Advertiser, Hopculture, Pete Brown) did not stop on 7 Dec. Each last arrived on 1 Dec, in the single batch when they were added (4 or 5 stories each, all within minutes). They are still read: last read 13 Dec 23:20, no errors, no failures. The feed as a whole got stories on 13 Dec. The health check took one setup batch as a "normal rhythm" and matched it to the 7 Dec marker. Most likely they are slow publishers, or their new stories are filtered out by the feed's relevance or age rules. Not proven yet.

The three suspects:
- Link safety refusing their URLs: ruled out for all four. It went live on 13 Dec, after they went quiet, and they show no failures.
- Source picking skipping them: confirmed for bbc.co.uk only, and only because its feed link is off. Ruled out for the other three, which were read on 13 Dec.
- Parser failing quietly: still open for the three Original Gravity sources. Zero arrivals with no error looks the same as a quiet publisher.

## Fifth source check (done, read-only)
I listed active sources that had arrivals on 3 or more days before 7 Dec and nothing since:
- BBC News Science & Environment on Eastbourne Briefing: the same pattern as bbc.co.uk. Its link is off and it was last read at 16:41 on 7 Dec. That makes two BBC links on that feed, both off, both last read just before the gate went live. Before the gate, gathering ignored whether a link was on. So these links may have been off for a long time without it showing. No record shows when they were switched off.
- GoNintendo on Pokémon Junior: still read (14 Dec 06:20, no failures) but nothing since 6 Dec. It is not flagged yet. Same read-but-empty question as the Original Gravity three.
- Sussex Bylines: already in the report as a site problem, so left alone.

## Proposed fix scope
A. Health check (the real defect, shared code):
- Skip sources whose feed link is off, or show them as "Off for this feed", never broken.
- Call something a gather bug only with a rhythm from real repeated arrivals (for example 3+ arrivals across 3+ different days), not one setup batch.
- Change the wording so a marker is never stated as the cause: "Went quiet after a gather change on <date>".
- Add tests for each case: link off, setup batch only, and a genuine stop.

B. bbc.co.uk and BBC Science & Environment: ask Adam whether Eastbourne Briefing should have it switched on. Do not switch it on without him.

C. Original Gravity three and GoNintendo: a read-only check for each source. Read its feed or page now, list the items found, and for each one record whether it was a duplicate, too old, not relevant or failed to parse. Fix shared code only if this shows a parser fault.

D. Fifth source check: list every active, linked source that arrived on 3+ distinct days before 7 Dec and has had nothing since. Then split them into errors, read-but-empty and link off.

## How we'll verify
- Health rule tests pass. Re-running the health check no longer flags bbc.co.uk or the Original Gravity three as Curatr bugs, unless check C finds a real parser fault.
- For each Original Gravity source, show the items found and where each one stopped. If there are fresh relevant items, one Gather on that source must store them, with the time and count shown.
- bbc.co.uk: if Adam switches it back on, one Gather stores new stories, with the time and count shown.
- Feed smoke and tenant checks still pass. Queue work stays on hold until this is reported.

## Technical details
- Marker list: supabase/functions/_shared/gatherChanges.ts. Rule: stoppedAfterChange and judgeSource in _shared/sourceHealthRules.ts. Caller: source-health-monitor/index.ts.
- Gate: canGatherSource in _shared/liveFeeds.ts (commit 245ff298, 7 Dec 16:57) needs topic_sources.is_active = true.
- bbc.co.uk source 7bc110f6: topic_sources.is_active = false for feed d224e606.
- Original Gravity sources 8c5f7fdf, 46d93986, 44773dff: topic_articles last created 1 Dec, about 16:20; content_sources.last_scraped_at 13 Dec, about 23:20; consecutive_failures 0.
