/**
 * Drip release planner: the one rule for when queued stories go live on a scheduled feed.
 * Pure, no I/O. Slots fall at startHour + k*interval (UTC) before endHour, each holding at
 * most `perRelease` stories. Slot identity is compared as epoch milliseconds, never text,
 * so database and JavaScript timestamp formats can never disagree.
 */
export interface DripSettings {
  intervalHours: number;
  perRelease: number;
  startHour: number;
  endHour: number;
}

export interface DripStory {
  id: string;
  /** Current release time (any parseable format) or null when not yet slotted. */
  scheduledAt: string | null;
  /** Tie-break for stories with no slot yet: oldest first. */
  createdAt: string;
}

const HOUR = 3_600_000;

export function normaliseDripSettings(s: Partial<Record<keyof DripSettings, number | null>>): DripSettings {
  const clamp = (v: number | null | undefined, lo: number, hi: number, d: number) =>
    Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v as number))) : d;
  const startHour = clamp(s.startHour, 0, 23, 6);
  let endHour = clamp(s.endHour, 1, 24, 22);
  if (endHour <= startHour) endHour = Math.min(24, startHour + 1);
  return {
    intervalHours: clamp(s.intervalHours, 1, 24, 4),
    perRelease: clamp(s.perRelease, 1, 50, 2),
    startHour,
    endHour,
  };
}

/** Release times strictly after `now`, in order, without end. */
export function* dripSlots(now: number, settings: DripSettings): Generator<number> {
  const { intervalHours, startHour, endHour } = settings;
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  for (let d = day.getTime(); ; d += 24 * HOUR) {
    for (let h = startHour; h < endHour; h += intervalHours) {
      const t = d + h * HOUR;
      if (t > now) yield t;
    }
  }
}

/**
 * Plans release times for every story still waiting for a future release.
 * Stories already due (time at or before now) are left alone for the publisher.
 * Stories keep their current order (current slot, then unslotted oldest first), and the
 * result is deterministic, so concurrent or repeated runs agree and any overfilled slot
 * is repaired on the next run.
 * Returns only the stories whose time changes: id -> new ISO time.
 */
export function planDripReleases(stories: DripStory[], now: number, settings: DripSettings): Map<string, string> {
  const ms = (v: string | null) => (v ? Date.parse(v) : NaN);
  const waiting = stories
    .filter((s) => !(ms(s.scheduledAt) <= now))
    .sort((a, b) => {
      const ta = ms(a.scheduledAt), tb = ms(b.scheduledAt);
      const ha = Number.isFinite(ta), hb = Number.isFinite(tb);
      if (ha !== hb) return ha ? -1 : 1;
      if (ha && ta !== tb) return ta - tb;
      const ca = Date.parse(a.createdAt), cb = Date.parse(b.createdAt);
      if (ca !== cb) return ca - cb;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const changes = new Map<string, string>();
  const slots = dripSlots(now, settings);
  let slot = slots.next().value as number;
  let used = 0;
  for (const s of waiting) {
    if (used >= settings.perRelease) {
      slot = slots.next().value as number;
      used = 0;
    }
    used++;
    if (ms(s.scheduledAt) !== slot) changes.set(s.id, new Date(slot).toISOString());
  }
  return changes;
}

/**
 * Of the stories now due on a scheduled feed, which to publish this run: oldest release
 * first, at most one release's worth, so a missed run never dumps a backlog at once.
 */
export function pickDueReleases<T extends { id: string; scheduledAt: string }>(due: T[], perRelease: number): T[] {
  return [...due]
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt) || (a.id < b.id ? -1 : 1))
    .slice(0, Math.max(1, perRelease));
}
