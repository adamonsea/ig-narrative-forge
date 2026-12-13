// Executes only the scope stored by the guarded request. Automatic schedules are never changed.
export interface ManualGatherJob { source_id: string | null; source_kind: 'news' | 'events' }
export function manualGatherTarget(topicId: string, job: ManualGatherJob) {
  if (job.source_kind === 'events') {
    if (!job.source_id) throw new Error('An event Gather must name one source');
    return { name: 'scrape-whats-on', body: { action: 'refresh', sourceId: job.source_id } };
  }
  return { name: 'universal-topic-scraper', body: { topicId, forceRescrape: true,
    ...(job.source_id ? { sourceIds: [job.source_id], singleSourceMode: true, maxSources: 1 } : {}) } };
}
export function manualGatherOutcome(data: any, kind: 'news' | 'events') {
  const ok = data?.success === true && !data?.skipped && !data?.error && !(data?.summary?.failedSources > 0);
  const count = kind === 'events' ? data?.found : data?.summary?.totalArticlesStored ?? data?.totalArticles;
  return { ok, stories: typeof count === 'number' && Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0 };
}