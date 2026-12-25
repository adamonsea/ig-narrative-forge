// Early capacity warnings: pure rules, no I/O. Warn with headroom, before a limit is hit.
// Used by queue-alert-monitor (every 15 min) and covered by src/test/capacityWarnings.test.ts.

export const FIRECRAWL_DAILY_CAP = 100; // must match checkDailyBudget in firecrawl-scraper
/** Firecrawl's billed units for one call: its own count when the call succeeded, nothing when it failed. */
export const firecrawlUnits = (status: number | null, credits: number): number => (status != null && status >= 200 && status < 300 ? credits : 0);
/** Start of the Firecrawl cap's day (UTC midnight), as an ISO time. */
export const firecrawlDayStart = (now = new Date()): string => `${now.toISOString().split('T')[0]}T00:00:00Z`;
/** Units used by a day's Firecrawl rows, whatever job asked: the one count the cap and the warning share. */
export const firecrawlUsed = (rows: { tokens_used?: number | null }[] | null | undefined): number => (rows ?? []).reduce((n, r) => n + (r.tokens_used || 0), 0);
/** Today's Firecrawl units across every job (scrape, events_fetch, source_resilience, source_discovery). */
// deno-lint-ignore no-explicit-any
export async function firecrawlUsedToday(db: any): Promise<number> {
  const { data, error } = await db.from('api_usage').select('tokens_used').eq('service_name', 'firecrawl').gte('created_at', firecrawlDayStart()).gt('tokens_used', 0).limit(5000);
  if (error) throw error;
  return firecrawlUsed(data);
}
export const FIRECRAWL_WARN_SHARE = 0.6; // first warning at 60% of the daily cap
export const FIRECRAWL_URGENT_SHARE = 0.85;
export const BLOCKED_WARN_SHARE = 0.1; // 10% of active sources blocked
export const BLOCKED_MIN_SOURCES = 3; // ignore one or two noisy sources
export const SWEEP_INTERVAL_MIN = 120; // automation cron runs every 2 hours
export const STARVED_AFTER_MIN = SWEEP_INTERVAL_MIN * 1.5; // overdue past one missed sweep
export const BACKLOG_WARN_MIN = 30; // oldest waiting job older than this
export const BACKLOG_URGENT_MIN = 90;
export const READER_FAULT_MIN_SOURCES = 3; // one or two failed reads are a blip

export interface CapacityMetrics {
  firecrawlUsedToday: number;
  activeSources: number;
  blockedSources: number;
  overdueFeedMinutes: number[]; // minutes each due active feed is past its next run
  oldestWaitingJobMinutes: Record<string, number | null>; // per queue name
  /** Events sources whose latest check (last 24h) failed in our own reading step, not at the site. */
  readerFaultSources?: number;
}

export interface CapacityWarning {
  key: string; // stable per kind+level, for de-duplication
  level: "warn" | "urgent";
  title: string;
  detail: string;
}

const BLOCK_PATTERN = /\b(403|429)\b|forbidden|blocked|captcha|too many requests|access denied|cloudflare/i;
export function isBlockedReason(reason: string | null | undefined): boolean {
  return !!reason && BLOCK_PATTERN.test(reason);
}

export function capacityWarnings(m: CapacityMetrics): CapacityWarning[] {
  const out: CapacityWarning[] = [];

  const share = m.firecrawlUsedToday / FIRECRAWL_DAILY_CAP;
  if (share >= FIRECRAWL_WARN_SHARE) {
    const level = share >= FIRECRAWL_URGENT_SHARE ? "urgent" : "warn";
    out.push({
      key: `firecrawl:${level}`, level,
      title: `Firecrawl at ${Math.round(share * 100)}% of today's cap`,
      detail: `${m.firecrawlUsedToday} of ${FIRECRAWL_DAILY_CAP} credits used today (UTC). At the cap, blocked sources stop being read until midnight.`,
    });
  }

  if (m.activeSources > 0 && m.blockedSources >= BLOCKED_MIN_SOURCES) {
    const rate = m.blockedSources / m.activeSources;
    if (rate >= BLOCKED_WARN_SHARE) {
      const level = rate >= BLOCKED_WARN_SHARE * 2 ? "urgent" : "warn";
      out.push({
        key: `blocked:${level}`, level,
        title: `${Math.round(rate * 100)}% of sources are being blocked`,
        detail: `${m.blockedSources} of ${m.activeSources} active sources failed twice or more with a block or rate-limit reply.`,
      });
    }
  }

  const starved = m.overdueFeedMinutes.filter((x) => x >= STARVED_AFTER_MIN);
  if (starved.length > 0) {
    const worst = Math.max(...starved);
    const level = worst >= SWEEP_INTERVAL_MIN * 3 ? "urgent" : "warn";
    out.push({
      key: `starved:${level}`, level,
      title: `${starved.length} feed(s) missed a scheduled gather`,
      detail: `Most overdue: ${Math.round(worst)} minutes past due. Sweeps run every ${SWEEP_INTERVAL_MIN} minutes.`,
    });
  }

  const faults = m.readerFaultSources ?? 0;
  if (faults >= READER_FAULT_MIN_SOURCES) {
    out.push({
      key: "reader:urgent", level: "urgent",
      title: `Our reader could not read ${faults} events sources`,
      detail: "The sites answered normally; our reading step was refused or failed. Check the workspace AI spending limit and credits first. No new events arrive from these sources until it reads again.",
    });
  }

  for (const [queue, age] of Object.entries(m.oldestWaitingJobMinutes)) {
    if (age == null || age < BACKLOG_WARN_MIN) continue;
    const level = age >= BACKLOG_URGENT_MIN ? "urgent" : "warn";
    out.push({
      key: `backlog:${queue}:${level}`, level,
      title: `${queue} backlog: oldest job waiting ${Math.round(age)} minutes`,
      detail: `Jobs are arriving faster than they finish.`,
    });
  }
  return out;
}
