// What the owner sees for Gather, from get_gather_status. Pure, so the rules are testable.
export const MANUAL_GATHER_COOLDOWN_MIN = 20; // mirrors manual_gather_cooldown() in SQL

export interface GatherStatus {
  source_id?: string | null;
  source_kind?: 'news' | 'events';
  status: "queued" | "running" | "done" | "failed" | null;
  requested_at: string | null;
  finished_at: string | null;
  stories_found: number | null;
  cooldown_until: string | null;
  last_gathered_at: string | null;
  next_auto_at: string | null;
  now: string;
}

export interface GatherView {
  phase: "ready" | "gathering" | "cooldown";
  canGather: boolean;
  cooldownMinutes: number; // whole minutes left, rounded up
  lastLine: string | null; // "Gathered 12 min ago"
  nextLine: string | null; // "Next automatic gather 14:40"
  cooldownLine: string | null; // "Next manual gather in 14 min"
  result: { ok: boolean; message: string } | null;
}

export function agoLabel(ms: number): string {
  const min = Math.floor(ms / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

function clock(at: Date, now: Date): string {
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  const sameDay = at.toLocaleDateString("en-GB", { timeZone: "Europe/London" }) === now.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  return sameDay ? time : `tomorrow ${time}`;
}

export function gatherView(s: GatherStatus | null, nowMs: number): GatherView {
  const now = new Date(nowMs);
  const gathering = s?.status === "queued" || s?.status === "running";
  const until = s?.cooldown_until ? Date.parse(s.cooldown_until) : 0;
  const left = until > nowMs ? Math.ceil((until - nowMs) / 60000) : 0;
  const phase: GatherView["phase"] = gathering ? "gathering" : left > 0 ? "cooldown" : "ready";
  const last = s?.last_gathered_at ? Date.parse(s.last_gathered_at) : NaN;
  const next = s?.next_auto_at ? Date.parse(s.next_auto_at) : NaN;
  let result: GatherView["result"] = null;
  if (s?.status === "done") {
    const n = s.stories_found ?? 0;
    result = s.source_kind === 'events'
      ? { ok: true, message: n === 0 ? 'No events found.' : `${n} ${n === 1 ? 'event' : 'events'} found. Check the Desk.` }
      : { ok: true, message: n === 0 ? "No new stories." : `${n} new ${n === 1 ? "story" : "stories"} in the Story pool.` };
  } else if (s?.status === "failed") {
    result = { ok: false, message: "Gather didn't finish. Some sources may not have been read." };
  }
  return {
    phase,
    canGather: phase === "ready",
    cooldownMinutes: left,
    lastLine: Number.isFinite(last) ? `Gathered ${agoLabel(nowMs - last)}` : null,
    nextLine: Number.isFinite(next) ? (next <= nowMs ? "Next automatic gather soon" : `Next automatic gather ${clock(new Date(next), now)}`) : null,
    cooldownLine: phase === "cooldown" ? `Next manual gather in ${left} min` : null,
    result,
  };
}
