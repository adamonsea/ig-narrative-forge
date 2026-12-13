/**
 * Parallel source gathering (source ingestion module). Each source gets a fresh scraper,
 * because scrapers keep per-run state (address, source, config); sharing one across
 * parallel sources let one source's articles be stored under another.
 */
export function mapIsolated<S, C, R>(
  sources: S[],
  makeScraper: () => C,
  run: (source: S, scraper: C) => Promise<R>,
): Promise<R>[] {
  return sources.map((source) => run(source, makeScraper()));
}

/** Keep three workers busy independently and reply before the gateway's 150s ceiling. */
export async function runIsolatedSources<S, R>(
  sources: S[],
  run: (source: S, signal: AbortSignal) => Promise<R>,
  failed: (source: S, error: unknown) => R,
  maxDurationMs = 110_000,
): Promise<R[]> {
  const results: R[] = [];
  const deadline = Date.now() + maxDurationMs;
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(3, sources.length) }, async () => {
    while (next < sources.length) {
      const index = next++;
      const source = sources[index]!;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        results[index] = failed(source, new Error('Gather could not confirm this source before the request deadline'));
        continue;
      }
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        results[index] = await Promise.race([run(source, controller.signal), new Promise<R>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error('Gather could not confirm this source before the request deadline'));
          }, remaining);
        })]);
      } catch (error) {
        results[index] = failed(source, error);
      } finally { clearTimeout(timer); }
    }
  }));
  return results;
}

/** Normal gathers await storage/run logging; only a dry probe has a short deadline. */
export async function awaitSourceResult<R>(result: Promise<R>, testMode: boolean): Promise<R> {
  if (!testMode) return result;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([result, new Promise<R>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Source probe timeout after 8000ms')), 8000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
