type GatherReply = {
  success?: boolean;
  status?: string;
  error?: string;
  articlesStored?: number;
  articlesScraped?: number;
  topicsProcessed?: number;
  summary?: { totalArticlesStored?: number; failedSources?: number };
  results?: GatherReply[];
  sourceResults?: { sourceName: string; success: boolean }[];
};

/** Both scraper and automation replies must be checked, including nested failures. */
export function gatherResult(data: GatherReply | null): { ok: boolean; message: string } {
  if (data?.success && data.topicsProcessed === 0) {
    return { ok: true, message: 'No sources were gathered.' };
  }
  if (data?.status === 'skipped_cooldown' || data?.status === 'skipped') {
    return { ok: true, message: 'Checked recently.' };
  }
  if (!data?.success || data.status === 'failure' || data.results?.some(result => !result.success) || (data.summary?.failedSources ?? 0) > 0) {
    const sources = data?.sourceResults ?? data?.results?.flatMap(result => result.sourceResults ?? []) ?? [];
    const names = [...new Set(sources.filter(source => !source.success).map(source => source.sourceName))];
    if (names.length > 0) {
      return { ok: false, message: `${names.slice(0, 3).join(', ')} didn't confirm completion. Check the Story pool before trying again.` };
    }
    return { ok: false, message: "Gather didn't finish for every source. Check the Story pool before trying again." };
  }
  const stored = data.summary?.totalArticlesStored ?? data.articlesStored ?? data.articlesScraped;
  return { ok: true, message: stored === 0 ? 'No new stories.' : stored !== undefined ? `${stored} ${stored === 1 ? 'story' : 'stories'} sent to the Story pool.` : 'Gather finished. Check the Story pool.' };
}

export function gatherFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/timeout|timed out|CPU|non-2xx|failed to fetch|network|connection|50[0234]/i.test(message)) {
    return "Gather couldn't confirm completion. Check the Story pool before trying again.";
  }
  return "Gather couldn't finish. Check the source link and the Story pool before trying again.";
}