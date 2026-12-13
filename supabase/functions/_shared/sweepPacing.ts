// Pacing for scheduled Gather sweeps: spreads next runs and keeps each sweep inside the gateway deadline.

/** Up to this share of the frequency is added at random, so feeds swept together drift apart. */
export const JITTER_SHARE = 0.2;
/** Never more than this much jitter, however long the frequency. */
export const MAX_JITTER_MS = 30 * 60 * 1000;
/** No new feed or source starts after this much of a sweep has passed (gateway cuts at 150s; one feed can take ~110s). */
export const SWEEP_START_BUDGET_MS = 30_000;
/** Feeds gathered at once by one sweep. */
export const SWEEP_CONCURRENCY = 3;

export function nextRunWithJitter(now: Date, frequencyHours: number, random: () => number = Math.random): Date {
  const base = Math.max(0, frequencyHours) * 60 * 60 * 1000;
  const r = Math.min(Math.max(random(), 0), 1);
  const jitter = Math.floor(r * Math.min(base * JITTER_SHARE, MAX_JITTER_MS));
  return new Date(now.getTime() + base + jitter);
}

/** Oldest due first, so anything left over is first next time. */
export function oldestDueFirst<T>(items: T[], dueAt: (item: T) => string | null | undefined): T[] {
  const t = (i: T) => { const v = dueAt(i); const n = v ? Date.parse(v) : NaN; return Number.isNaN(n) ? 0 : n; };
  return [...items].sort((a, b) => t(a) - t(b));
}

/**
 * Runs items with limited concurrency, starting none after the budget.
 * Unstarted items are returned as deferred and keep their due time.
 */
export async function runWithinBudget<T, R>(
  items: T[],
  run: (item: T) => Promise<R>,
  opts: { budgetMs?: number; concurrency?: number; now?: () => number } = {},
): Promise<{ results: R[]; deferred: T[] }> {
  const budget = opts.budgetMs ?? SWEEP_START_BUDGET_MS;
  const concurrency = Math.max(1, opts.concurrency ?? SWEEP_CONCURRENCY);
  const now = opts.now ?? Date.now;
  const started = now();
  const results: R[] = [];
  let next = 0;
  let stopped = false;
  const worker = async () => {
    while (!stopped && next < items.length) {
      if (now() - started >= budget) { stopped = true; break; }
      const item = items[next++] as T;
      results.push(await run(item));
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return { results, deferred: items.slice(next) };
}
