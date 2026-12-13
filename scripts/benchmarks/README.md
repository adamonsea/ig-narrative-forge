# Gather capacity proof harness

This is **not** a production queue. No customer sources are gathered and no reader records are changed.

## Reproduce in an isolated test run

1. Provision only the service-role benchmark table/RPC using the creation migration recorded on 13 December. Do not provision cron jobs.
2. Review `universal_scraper_fixture.patch` against the current existing worker before temporarily installing its fixture branch. It checks the service key before parsing fixtures and does no database lookup, enrichment, provider call, storage or publishing.
3. Deploy only that existing worker. Run `python3 scripts/benchmarks/gather_capacity.py` with the project's `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment variables. Never print the key. Output defaults to `/tmp/gather-capacity.json`.
4. The script asserts 120 successful requests, a synchronised 30-request burst, ten pairs of real concurrent claim transactions with 60 unique claims each, no active-lease reclaim, and correct pending/expired/future/active behaviour. Every inserted row is deleted by its exact batch ID.
5. Separately verify that anonymous callers cannot read the table or execute the claim RPC.
6. Remove the temporary branch, redeploy the original worker and drop only the benchmark table/RPC. Keep production tables unchanged.

## What it proves

- Production parsers can run on controlled RSS/HTML fixtures in the deployed worker.
- The deployed worker accepted a 30-request fixture burst without HTTP failures.
- The candidate `UPDATE ... FROM (SELECT ... FOR UPDATE SKIP LOCKED)` claim is atomic under actual concurrent database requests.
- Expired leases can be recovered; active leases and future jobs are excluded.

## What it does not prove

- Real source downloading, RSS discovery, robots handling, publisher blocks, enrichment, storage, logging, fallback cost or Firecrawl throughput.
- Per-worker CPU usage (worker wall time is not CPU time), a 110-second whole-worker deadline, one-hour sustained throughput, a global concurrency limit or 50 successful gathers/minute.
- The simulated retry case only waits one second. It does not contact Firecrawl or test provider retries.

Fixture throughput must **never** be converted into a production capacity claim. The production queue gate stays closed until the remaining end-to-end proofs exist.
