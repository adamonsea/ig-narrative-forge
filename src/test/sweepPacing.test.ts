import { describe, it, expect } from 'vitest';
import { nextRunWithJitter, oldestDueFirst, runWithinBudget, MAX_JITTER_MS } from '../../supabase/functions/_shared/sweepPacing';

const now = new Date('2026-12-13T12:00:00Z');
const H = 3600_000;

describe('next run spread', () => {
  it('never runs earlier than the frequency', () => {
    expect(nextRunWithJitter(now, 2, () => 0).getTime()).toBe(now.getTime() + 2 * H);
  });
  it('adds at most a fifth of the frequency', () => {
    expect(nextRunWithJitter(now, 1, () => 0.9999).getTime() - now.getTime()).toBeLessThanOrEqual(1.2 * H);
  });
  it('caps the spread at 30 minutes for long frequencies', () => {
    expect(nextRunWithJitter(now, 24, () => 1).getTime() - now.getTime()).toBe(24 * H + MAX_JITTER_MS);
  });
  it('feeds run together no longer land on the same minute', () => {
    const seq = [0.1, 0.5, 0.9];
    const minutes = new Set(seq.map(r => nextRunWithJitter(now, 1, () => r).getUTCMinutes()));
    expect(minutes.size).toBe(3);
  });
});

describe('time-budgeted sweep', () => {
  it('starts the most overdue feeds first', () => {
    const items = [{ id: 'b', due: '2026-12-13T11:00:00Z' }, { id: 'a', due: '2026-12-13T09:00:00Z' }];
    expect(oldestDueFirst(items, i => i.due).map(i => i.id)).toEqual(['a', 'b']);
  });
  it('starts nothing after the budget and defers the rest in order', async () => {
    let clock = 0;
    const out = await runWithinBudget([1, 2, 3, 4, 5], async n => { clock += 20; return n; }, { budgetMs: 30, concurrency: 1, now: () => clock });
    expect(out.results).toEqual([1, 2]);
    expect(out.deferred).toEqual([3, 4, 5]);
  });
  it('a failed feed does not stop the others', async () => {
    const out = await runWithinBudget([1, 2, 3], async n => (n === 2 ? 'failed' : 'ok'), { concurrency: 2 });
    expect(out.results.sort()).toEqual(['failed', 'ok', 'ok']);
    expect(out.deferred).toEqual([]);
  });
});
