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
