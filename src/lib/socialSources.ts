/**
 * Social sources in the app: the shared rules (re-exported) plus the one status a followed channel shows.
 * Same status vocabulary and priority as news and events sources (Checking, Can't read, Quiet; nothing when fine).
 */
export * from "../../supabase/functions/_shared/socialSources.ts";
import { SOCIAL } from "../../supabase/functions/_shared/socialSources.ts";
import { quietGapDays, rhythmLabel } from "./sourceRhythm";
import type { SourceStatus } from "./sourceStatus";

export interface SocialSource {
  id: string; topic_id: string; platform: string; account_id: string; account_name: string; handle: string | null; url: string; is_active: boolean;
  quiet_reads: number; last_new_at: string | null; next_check_after: string | null; last_checked_at: string | null; failed_reads: number; last_error: string | null; created_at: string;
}
export interface SocialItem {
  id: string; topic_id: string; source_id: string; platform: string; external_id: string; account_name: string; title: string; url: string;
  thumbnail_url: string | null; published_at: string; status: "pool" | "approved" | "skipped" | "expired";
  account_handle?: string | null; linked_url?: string | null; reported_at?: string | null;
}
export interface FeedShort { id: string; platform: string; external_id: string; account_name: string; title: string; url: string; thumbnail_url: string | null; published_at: string; account_handle?: string | null; linked_url?: string | null }

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" }).format(new Date(iso));

/** Priority: Checking, Can't read, Quiet. Null = fine, so the row shows nothing. */
export function socialStatus(s: Pick<SocialSource, "last_checked_at" | "failed_reads" | "quiet_reads" | "last_new_at"> & { platform?: string; last_error?: string | null }, now: number): SourceStatus | null {
  const what = s.platform === "bluesky" ? "account" : "channel";
  if (s.failed_reads >= SOCIAL.failedReads) return { key: "cant_read", label: "Can't read", sentence: s.last_error === "private" || s.last_error === "labelled" ? "This account asks not to be shown outside Bluesky." : `We couldn't read this ${what}.`, tone: "failing" };
  if (!s.last_checked_at) return { key: "checking", label: "Checking", sentence: `Checking this ${what}.`, tone: "new" };
  const gap = quietGapDays(s.quiet_reads, s.last_new_at, now);
  if (gap) {
    const since = s.last_new_at ? `Nothing new since ${shortDate(s.last_new_at)}.` : "Nothing new yet.";
    return { key: "quiet", label: "Quiet", sentence: `${since} Checked ${rhythmLabel(gap)}.`, tone: "new" };
  }
  return null;
}

const ADD_ERRORS: Record<string, string> = {
  off: "YouTube channels aren't switched on for this feed.",
  not_channel: "That isn't a channel. Paste a channel link or @handle.",
  not_found: "We couldn't find that channel. Check the link.",
};
const SUGGEST_ERRORS: Record<string, string> = {
  no_key: "Suggestions aren't available yet.",
  quota: "Suggestions are used up for today. Try again tomorrow.",
};
/** The one sentence shown when channels could not be suggested. */
export const suggestError = (reason?: string) => (reason && SUGGEST_ERRORS[reason]) || "We couldn't find channels just now.";

/** The one sentence shown when a channel could not be followed. */
export const channelAddError = (reason?: string) => (reason && ADD_ERRORS[reason]) || "The channel couldn't be added. Try again.";

/** "3 hours ago" style age for a Desk card. */
export function shortAge(publishedAt: string, now: number): string {
  const h = Math.max(0, Math.round((now - Date.parse(publishedAt)) / 3_600_000));
  if (h < 1) return "Just now";
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}
