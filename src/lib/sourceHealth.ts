import { eventSourceNeedsReview } from "./eventSourceFailures";
import { sourceErrorMessage } from "./userFacingError";

/**
 * Source health on the Sources tab, judged against each source's own rhythm.
 *
 *   failing (red)  – repeated read failures, never silence or one failed check alone
 *   quiet (amber)  – unusually silent, or no upcoming events in the feed
 *   new (neutral)  – added under 3 days ago and nothing yet
 *   healthy (green)– otherwise
 *
 * Pure, so the rules are tested and the same everywhere.
 */
export type SourceHealth = "healthy" | "quiet" | "failing" | "new";

export const FAILURES_FOR_RED = 3;
export const SILENT_DAYS_FOR_QUIET = 14;
export const QUIET_GAP_MULTIPLIER = 2.5;
export const NEW_SOURCE_DAYS = 3;
const MIN_QUIET_DAYS = 2;
const FALLBACK_QUIET_DAYS = 7;

const DAY = 86_400_000;
const utc = (ymd: string) => Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`);
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY);
const londonDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** Median gap in days between consecutive arrival days; null with fewer than 3 arrival days. */
export function typicalGapDays(arrivalDays: string[]): number | null {
  const days = [...new Set(arrivalDays.map((d) => d.slice(0, 10)))].sort();
  if (days.length < 3) return null;
  const gaps = days.slice(1).map((d, i) => daysBetween(days[i]!, d)).sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  return (gaps.length % 2 ? gaps[mid] : (gaps[mid - 1]! + gaps[mid]!) / 2)!;
}

export interface NewsHealthInput {
  consecutiveFailures?: number | null | undefined;
  lastError?: string | null | undefined;
  arrivalDays: string[];
  lastArrivalAt?: string | null | undefined;
  addedAt?: string | null | undefined;
  today: string; // YYYY-MM-DD, London
}

export interface HealthVerdict {
  health: SourceHealth;
  /** One plain sentence for the panel. */
  reason: string;
  /** Short label for the card when it needs a look. */
  label: string;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function rhythmSentence(gap: number | null): string | null {
  if (gap === null) return null;
  if (gap <= 1) return "Usually something every day";
  return `Usually something every ${Math.round(gap)} days`;
}

export function newsSourceHealth(i: NewsHealthInput): HealthVerdict {
  const fails = Number(i.consecutiveFailures) || 0;
  if (fails >= FAILURES_FOR_RED) {
    return { health: "failing", label: "Needs review", reason: i.lastError ? sourceErrorMessage(i.lastError) : `The last ${fails} checks couldn't read this source. Check the link.` };
  }
  const lastDay = i.lastArrivalAt ? londonDay(i.lastArrivalAt) : [...i.arrivalDays].sort().pop() ?? null;
  if (!lastDay) {
    const age = i.addedAt ? daysBetween(londonDay(i.addedAt), i.today) : SILENT_DAYS_FOR_QUIET;
    if (age >= SILENT_DAYS_FOR_QUIET) return { health: "quiet", label: "Nothing in 14 days", reason: `Nothing has come through since it was added ${plural(age, "day")} ago.` };
    if (age >= NEW_SOURCE_DAYS) return { health: "quiet", label: "Nothing yet", reason: `Added ${plural(age, "day")} ago and nothing has come through yet.` };
    return { health: "new", label: "Just added", reason: "Just added. The first stories usually arrive within a day." };
  }
  const silent = daysBetween(lastDay, i.today);
  if (silent >= SILENT_DAYS_FOR_QUIET) {
    return { health: "quiet", label: `Nothing in ${silent} days`, reason: `Nothing has come through for ${plural(silent, "day")}.` };
  }
  const gap = typicalGapDays(i.arrivalDays);
  const quietAfter = gap === null ? FALLBACK_QUIET_DAYS : Math.max(MIN_QUIET_DAYS, QUIET_GAP_MULTIPLIER * gap);
  if (silent >= quietAfter) {
    const usual = rhythmSentence(gap);
    return {
      health: "quiet",
      label: `Quiet ${plural(silent, "day")}`,
      reason: usual ? `${usual}, but nothing for ${plural(silent, "day")}.` : `Nothing for ${plural(silent, "day")}.`,
    };
  }
  return { health: "healthy", label: "Flowing", reason: rhythmSentence(gap) ?? "Flowing normally." };
}

export interface EventsHealthInput {
  lastError?: string | null | undefined;
  lastCheckedAt?: string | null | undefined;
  /** Failed checks in a row; one alone is a blip, not a broken source. */
  consecutiveFailures?: number | null | undefined;
  upcoming: number;
}

export const RETRY_NOTE = "The last check didn't get through. Curatr will try again.";

export function eventSourceHealth(i: EventsHealthInput): HealthVerdict {
  if (eventSourceNeedsReview(i.consecutiveFailures, i.upcoming, !!i.lastError)) {
    return { health: "failing", label: "Needs review", reason: sourceErrorMessage(i.lastError) };
  }
  const retry = i.lastError ? ` ${RETRY_NOTE}` : "";
  if (!i.lastCheckedAt) return { health: "new", label: "Not checked yet", reason: "Not checked yet. It's read twice a day." };
  if (i.upcoming === 0) return { health: "quiet", label: "Nothing coming up", reason: `Nothing from here is in your feed right now.${retry}` };
  return { health: "healthy", label: "Flowing", reason: `${plural(i.upcoming, "event")} coming up in your feed.${retry}` };
}

const RANK: Record<SourceHealth, number> = { failing: 0, quiet: 1, new: 2, healthy: 3 };

/** Sources that need a look first (red, then amber), then the rest by name. */
export function attentionOrder<T extends { health: SourceHealth; name: string }>(a: T, b: T): number {
  return RANK[a.health] - RANK[b.health] || a.name.localeCompare(b.name);
}

export const needsAttention = (h: SourceHealth) => h === "failing" || h === "quiet";
