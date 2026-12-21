// When the gather code changed in a way that could stop arrivals (UTC). Append a date whenever
// gather/scraper behaviour changes; the daily health check uses it to tell Curatr bugs from quiet sites.
export const GATHER_CODE_CHANGES: string[] = [
  '2026-12-06T11:30:00Z', // quiet-RSS shortcut
  '2026-12-07T15:00:00Z', // stale RSS falls through to the page again
  '2026-12-13T16:27:00Z', // multi-source runs use separate edge CPU allowances
  '2026-12-20T21:30:00Z', // story links with dates/underscores/numbers; pages no longer requested as zstd
  '2026-12-21T12:32:00Z', // quiet sources read less often on timed gathers; a page is paid for once per feed
];
export const gatherChangeTimes = (): number[] => GATHER_CODE_CHANGES.map((d) => Date.parse(d)).filter(Number.isFinite);
