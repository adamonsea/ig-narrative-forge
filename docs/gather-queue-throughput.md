# Gather queue throughput (draft maths, to be proven before building)

## Demand at 1,000 feeds
- Today: 18 feeds, 77 active sources (≈4.3 per feed); 12 of 18 feeds gather every 12 hours.
- Planning figure: 8 sources per feed → 8,000 sources.
- At today's mix (mostly 12-hourly): ≈16,000 source gathers a day ≈ 11 a minute.
- Hard case (every 6 hours): ≈32,000 a day ≈ 22 a minute. Design target: 25 a minute sustained, 50 a minute for an hour of catch-up.

## Time per source (live, last 14 days, small sample n=16)
- Median 1.6s, 90th percentile 19s, slowest 35s. A slow page-reading source has taken ~55s; the per-source hard ceiling is 110s.
- Planning figure: 15s average, 110s worst.

## Supply model
- A dispatcher runs every minute, claims up to K jobs (skip-locked) and starts each in its own one-source worker (its own 2s CPU and 150s limit), so CPU never adds up inside one worker.
- Sustained throughput ≈ K per minute, as long as K × average time ÷ 60 ≤ the concurrency we allow.
- K = 30: 30 a minute ≥ 25 target; in-flight ≈ 30 × 15 ÷ 60 ≈ 8 workers on average, ≈ 30 at worst.
- Firecrawl Standard allows 25 at once, so fallback calls need their own cap (≤ 20) inside the jobs.
- Catch-up: a 3,000-job backlog clears in ≈ 100 minutes at K = 30.

## What must be proven before building on these numbers
1. Per-source time and CPU on a larger sample: 100+ single-source runs across RSS, page reading and Firecrawl, from the queue's own logs.
2. A 30-at-once spike of real single-source workers: no CPU or gateway failures, no rise in publisher blocks.
3. Claim safety: two dispatchers at once never take the same job.
Pass = all three hold; otherwise lower K and re-measure.
