# Gather queue throughput (not yet proven)

## Verification gate, 13 Dec 2026
- The 18:20 scheduled automation run completed in 0.140s with no due feeds. This verifies an idle run only, not busy-run pacing. No logs were available for `automated-scheduler`.
- A fresh live query confirms only 16 timed `scrape_jobs` rows in the last 14 days. These are historical logs, not queue-worker measurements; they contain no CPU measurement.
- No production queue, claim function or test queue has been created. None of the three capacity proofs below has passed. Customer sources must not be repeatedly gathered to obtain benchmark samples.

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
