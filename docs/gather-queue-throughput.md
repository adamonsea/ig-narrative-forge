# Gather queue throughput (not yet proven)

## Verification gate, 13 Dec 2026
- The 18:20 scheduled automation run completed in 0.140s with no due feeds. This verifies an idle run only, not busy-run pacing. No logs were available for `automated-scheduler`.
- A fresh live query confirms only 16 timed `scrape_jobs` rows in the last 14 days. These are historical logs, not queue-worker measurements; they contain no CPU measurement.
- No production queue has been created. An isolated service-role-only test table and candidate claim RPC were used for fixture proofs on 13 December; they contain no customer links. Claim safety passed; full source and provider capacity remain unproven. Customer sources must not be repeatedly gathered to obtain benchmark samples.

## Demand at 1,000 feeds
- Today: 18 feeds, 77 active sources (≈4.3 per feed); 12 of 18 feeds gather every 12 hours.
- Planning figure: 8 sources per feed → 8,000 sources.
- A 12-hourly planning case: 16,000 source gathers a day = 11.11 a minute. This is not a weighted measurement of today's mixed frequencies.
- Hard case (every 6 hours): 32,000 a day = 22.22 a minute. Design target: 25 a minute sustained, 50 a minute for an hour of catch-up, before retry demand.

## Time per source (live, last 14 days, small sample n=16)
- Median 1.6s, 90th percentile 19s, slowest 35s. A slow page-reading source has taken ~55s; the per-source hard ceiling is 110s.
- Planning figure: 15s average, not yet measured. The coordinator's 110s wait is not proof that a child worker stops at 110s: the single-source handler still declares a 180s normal-run budget. A worker deadline, including fallbacks and persistence, must be demonstrated before using 110s as a bound.

## Supply model
- Proposed dispatcher: every minute, claim at most K jobs atomically and start separate one-source workers. This isolates per-worker CPU allowances but does not prove any individual source fits its allowance.
- K is a start-rate ceiling, not a successful completion rate. Sustained concurrency is approximately starts/minute × mean duration/60; retries, failures and provider waits reduce useful throughput.
- K = 30 implies 7.5 average workers at a 15s mean. At a genuine 110s duration, 30-job minute batches overlap: up to 60 workers, not 30 (steady-rate equivalent 55). A global cap must apply across dispatcher invocations.
- K = 30 cannot meet the 50/minute catch-up target. K = 50 implies 12.5 average workers at 15s, up to 100 workers for overlapping 110s batches (steady-rate equivalent 91.67). This is a candidate to test, not an approved setting.
- A proposed Firecrawl cap of 20 permits at most 1,200/mean_call_seconds calls per minute. With every job using fallback, 30/minute requires calls averaging ≤40s; 50/minute requires ≤24s. Actual fallback share, latency and account limits remain unverified.
- A 3,000-job backlog with ongoing worst-case arrivals (22.22/minute) clears in approximately 386 minutes at 30 successful completions/minute, or 108 minutes at 50. The previous 100-minute figure at K = 30 assumed no new arrivals and no retries. One hour at 50 clears only about 1,667 queued jobs after ongoing arrivals.

## What must be proven before building on these numbers
1. Per-source time and CPU on a larger sample: 100+ single-source runs across RSS, page reading and Firecrawl, using an isolated benchmark harness before a production queue exists. Record worker wall time, CPU termination, success, retries and provider usage. Fixtures alone prove mechanics, not live publisher capacity.
2. A 30-at-once spike of real single-source workers: no CPU or gateway failures, no rise in publisher blocks.
3. Claim safety: two dispatchers at once never take the same job, using a disposable test table and the exact proposed atomic claim SQL. A simulation without concurrent database transactions does not pass this gate.
Pass = all three hold and measured successful completion capacity exceeds arrival plus retry demand with bounded provider concurrency. A 30-at-once spike alone does not prove an hour at 50/minute. If capacity falls short, lower the declared capacity or change the design and repeat the proofs; do not build on the original figures.

## Isolated fixture results, 18:30 UTC, 13 December

Measured results are saved in `gather-capacity-fixtures-2026-12-13.json`; the reproducible harness and temporary existing-worker patch are in `scripts/benchmarks/`. No new edge function or production queue was added.

1. **Larger worker sample: partial, not an end-to-end pass.** 120/120 deployed-worker fixture requests succeeded in 6.381s (40 RSS, 40 HTML, 40 one-second simulated waits). Worker median 11.584ms, p90 1,002.048ms, max 1,011.728ms. RSS fixtures exercise the existing parser with 20 embedded full-text items; HTML fixtures exercise the existing extractor. No source fetch, enrichment, storage or Firecrawl call occurs. All requests returned normally; a CPU-log search returned no matches, but no CPU utilisation measurement exists. These fixtures do not prove a 110s complete-source deadline.
2. **30-at-once burst: fixture mechanics pass, publisher proof remains open.** A thread barrier released 30 requests together; 30/30 succeeded in 1.403s with no HTTP failures. This proves only the fixture workload on the deployed worker, not real publisher block rates, overlapping slow gathers, or a sustained hour at 50/minute.
3. **Atomic claim safety: passed against the live database.** Ten rounds of two concurrent dispatchers each claimed 30 jobs from a 60-job disposable batch: 600 unique claims, zero duplicates, zero immediate reclaims of active jobs. Additional checks claimed pending and expired-lease rows while excluding future work and active leases, with attempts incremented correctly. Anonymous table/RPC access returned 401. Every batch was removed by its exact batch ID; the benchmark table was empty afterwards.

**Decision:** retain the corrected demand and backlog maths above, but declare no measured production completion rate. Fixture rates (~1,128/min in the sample) are deliberately excluded from planning. Source-download latency, provider allowance/concurrency, persistence, CPU and sustained success/retry demand still need end-to-end evidence on controlled, publicly reachable fixtures. There is no basis yet to promise 1,000 feeds will gather smoothly.

Safety checks during the probe: 30 link-safety/pacing tests, 15 feed checks and 24 tenant checks passed. The temporary fixture branch is removed after measurement; only its patch is retained for reproduction. No reader figures or customer source settings were changed.

Cleanup confirmed: the original worker was redeployed and the benchmark table/RPC were dropped. The two migration records remain for audit/reproduction; no live benchmark schema remains. The migration checker reported 230 pre-existing policy/permission findings, none introduced by these fixtures; they remain for the planned security review.

## End-to-end measurement, 13 Dec 2026 (real downloads, parsing and storage; test-only feed)
12 public sources (10 RSS, 2 web pages) on a private test feed. Raw data: docs/gather-e2e-2026-12-13.json.
- One at a time: 12/12 succeeded, 69 articles stored, 78 s total. Per source median 4.4 s, p90 10.2 s, max 20.6 s (DW). Mean ≈ 6.5 s.
- 12 at once (first burst): 9/12 succeeded; 3 failed with WORKER_RESOURCE_LIMIT (France24, ABC, Independent: the sources with the most articles).
- Follow-up 3, 6, 9, 12 at once, twice each: 96/96 succeeded, max 25.7 s. Resource failures are intermittent, not a fixed ceiling.
- Implication: one worker slot completes ≈ 9 sources/min. 25/min needs ≈ 3 parallel slots, 50/min ≈ 6. Design: cap parallel workers at 6, retry a 546 once after a delay, never more than 12 at once until resource limits are understood.
- Not proven: Firecrawl fallback (none needed here), CPU per source (not exposed in logs), sustained hours of load, behaviour at 8,000 sources.
- Found: `last_successful_method` is never written on these runs, which explains 76/77 sources having no recorded reading method.
