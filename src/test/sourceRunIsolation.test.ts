import { afterEach, describe, expect, it, vi } from 'vitest';
import { runIsolatedSources, awaitSourceResult } from '../../supabase/functions/_shared/sourceIsolation';
import { StandardizedScraperResponse } from '../../supabase/functions/_shared/scraper-response-types';

describe('source run isolation', () => {
  afterEach(() => vi.useRealTimers());
  it('does not report a normal Gather as failed before slow storage finishes', async () => {
    vi.useFakeTimers();
    const result = awaitSourceResult(new Promise<number>(resolve => setTimeout(() => resolve(5), 55_000)), false);
    await vi.advanceTimersByTimeAsync(55_000);
    expect(await result).toBe(5);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('retains the short dry-probe deadline and cleans up its timer', async () => {
    vi.useFakeTimers();
    const result = awaitSourceResult(new Promise<never>(() => {}), true);
    const assertion = expect(result).rejects.toThrow('Source probe timeout after 8000ms');
    await vi.advanceTimersByTimeAsync(8000);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });
  it('runs every source once, at most three concurrently, preserving source order', async () => {
    let active = 0;
    let peak = 0;
    const called: number[] = [];
    const result = await runIsolatedSources([1, 2, 3, 4, 5], async source => {
      called.push(source); active++; peak = Math.max(peak, active);
      await Promise.resolve(); active--; return source;
    }, () => -1);
    expect(result).toEqual([1, 2, 3, 4, 5]);
    expect(called).toEqual([1, 2, 3, 4, 5]);
    expect(peak).toBe(3);
  });
  it('does not let a stuck source prevent later sources from running and reports it as unconfirmed', async () => {
    vi.useFakeTimers();
    const called: number[] = [];
    const result = runIsolatedSources([1, 2, 3, 4, 5], async source => {
      called.push(source);
      if (source === 1) return new Promise<number>(() => {});
      return source;
    }, () => -1, 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await result).toEqual([-1, 2, 3, 4, 5]);
    expect(called).toEqual([1, 2, 3, 4, 5]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('keeps successful results when a source hits a processing limit, without retrying', async () => {
    const called: number[] = [];
    const result = await runIsolatedSources([1, 2, 3], async source => {
      called.push(source); if (source === 2) throw new Error('CPU Time exceeded');
      return { source, ok: true };
    }, source => ({ source, ok: false }));
    expect(result).toEqual([{ source: 1, ok: true }, { source: 2, ok: false }, { source: 3, ok: true }]);
    expect(called).toEqual([1, 2, 3]);
  });
  it('counts stored zero honestly and reports partial failures', () => {
    const response = new StandardizedScraperResponse();
    response.addSourceResult({ sourceId: 'one', sourceName: 'One', success: true, articlesFound: 8, articlesScraped: 8, articlesStored: 0 });
    response.addSourceResult({ sourceId: 'two', sourceName: 'Two', success: false, articlesFound: 0, articlesScraped: 0 });
    const result = response.finalize();
    expect(result.summary.totalArticlesStored).toBe(0);
    expect(result.summary.failedSources).toBe(1);
    expect(result.status).toBe('partial_success');
  });
});