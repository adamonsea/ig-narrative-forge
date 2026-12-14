# Gather regression since 7 Dec: diagnosis plan

Goal: find the one change on 7 Dec that stopped four news sources, fix its cause, prove new stories land, and check for others. Out of scope: site problems (Sussex Bylines, Des de Moor, BN1 403), Firecrawl plan, the gather queue.

How we'll know it works: all four sources show new stories in their feed after a re-gather, and the weekly health check no longer flags them.

## Step 1. Name the change (read-only)
- List every commit and migration from 6 to 8 Dec that touches gathering: scrapers, shared fetch helpers, source filtering, schedules, health rules.
- Check deploy times of gather services against the last successful story for each of the four sources.
- Result: one named change, with its time matching when the four went silent.

## Step 2. What the four share (read-only)
- For each source: URL, feed type (RSS, Atom, web page), reading method, last success, last error, and what the scraper logged on recent runs.
- Compare with healthy sources on the same feeds. Likely suspects to confirm or rule out, not assumed:
  - a new link or redirect check refusing their URL shape (redirects to another host, http to https, feed proxies such as feedburner);
  - a change to how sources are picked per run (oldest-first, time limit, single-source mode) skipping them;
  - a parser change failing their feed format quietly (zero articles, no error).
- Result: the shared trait, shown in logs or data, not guessed.

## Step 3. Fix the cause
- One fix in the shared code path, not per-source settings.
- Add a test that reproduces the shared trait and fails before the fix.
- Re-check that link-safety still refuses private addresses.

## Step 4. Prove it
- Re-gather each of the four sources.
- Show new stories stored for each, with time and count.
- Run feed smoke and tenant checks.

## Step 5. Look for a fifth
- Query every active source: arriving before 7 Dec, nothing since, not flagged as a Curatr bug.
- List any found and whether the same fix covers them.

## Step 6. Report before any queue work
- What changed, why these four, the fix, the proof, any others found.
- Queue work stays held until Adam says go.

## Technical details
- Sources: content_sources, topic_sources, articles (first_seen per source), scrape_jobs, job_runs, edge function logs for universal-topic-scraper and universal-scraper.
- Git: git log --since 2026-12-06 --until 2026-12-09 on supabase/functions and supabase/migrations.
- Source health job: check whether its "gather change on 2026-12-07" label comes from a recorded deploy or a guess.
