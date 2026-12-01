import { WHATS_ON_MAX, type WhatsOnFeedEvent, type WhatsOnSet } from "./whatsOn";

/** Public payload contains only Featured groups and reader-visible events. */
export interface PublicEventTheme {
  id: string;
  name: string;
  upcoming: number;
  events: WhatsOnFeedEvent[];
}

export type ReaderEventSet = WhatsOnSet<WhatsOnFeedEvent> & { themeId?: string };
export const THEME_WAKE_COUNT = 3;
export const MAX_READER_THEMES = 2;

const bySoonest = (a: WhatsOnFeedEvent, b: WhatsOnFeedEvent) =>
  a.start_date.localeCompare(b.start_date) || (a.start_time ?? "99").localeCompare(b.start_time ?? "99") || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);

/** Keep the first time-based slot; share each event once, then order by urgency. */
export function readerEventSets(base: WhatsOnSet<WhatsOnFeedEvent>[], themes: PublicEventTheme[]): ReaderEventSet[] {
  const awake = themes.filter((t) => t.upcoming >= THEME_WAKE_COUNT && t.events.length > 0)
    .map((t) => ({ ...t, events: [...t.events].sort(bySoonest) }))
    .sort((a, b) => {
      const firstA = a.events[0], firstB = b.events[0];
      return firstA && firstB ? bySoonest(firstA, firstB) || a.id.localeCompare(b.id) : 0;
    });
  // No featured/awake groups means exactly the old sets, references and ordering.
  if (!awake.length) return base;
  const used = new Set<string>();
  const take = (events: WhatsOnFeedEvent[]) => {
    const picked = events.filter((e) => !used.has(e.id)).slice(0, WHATS_ON_MAX);
    picked.forEach((e) => used.add(e.id));
    return picked;
  };
  const first = base[0];
  const leading: ReaderEventSet[] = first ? [{ ...first, events: take(first.events) }] : [];
  const rest: ReaderEventSet[] = [];
  let featured = 0;
  for (const t of awake) {
    if (featured >= MAX_READER_THEMES) break;
    const events = take(t.events);
    if (!events.length) continue;
    rest.push({ kind: "month", themeId: t.id, label: t.name, events });
    featured += 1;
  }
  for (const s of base.slice(first ? 1 : 0)) {
    const events = take(s.events);
    if (events.length) rest.push({ ...s, events });
  }
  rest.sort((a, b) => {
    const firstA = a.events[0], firstB = b.events[0];
    return firstA && firstB ? bySoonest(firstA, firstB) || a.label.localeCompare(b.label) : 0;
  });
  return [...leading, ...rest];
}

export type ReaderEventUnit = { kind: "event"; event: WhatsOnFeedEvent } | { kind: "set"; set: ReaderEventSet };

/** Individual/Events views: the first time card stays first; themes join by date. */
export function readerEventRun(events: WhatsOnFeedEvent[], sets: ReaderEventSet[], allLoaded: boolean): ReaderEventUnit[] {
  if (!sets.some((s) => s.themeId)) return events.map((event) => ({ kind: "event", event }));
  const first = sets[0];
  const groups = sets.filter((s, i) => i === 0 || s.themeId);
  const included = new Set(groups.flatMap((s) => s.events.map((e) => e.id)));
  const out: ReaderEventUnit[] = first ? [{ kind: "set", set: first }] : [];
  const rest = groups.filter((s) => s !== first);
  let groupIndex = 0;
  for (const event of events) {
    while (groupIndex < rest.length) {
      const set = rest[groupIndex], soonest = set?.events[0];
      if (!set || !soonest || bySoonest(soonest, event) > 0) break;
      out.push({ kind: "set", set });
      groupIndex += 1;
    }
    if (!included.has(event.id)) out.push({ kind: "event", event });
  }
  if (allLoaded) for (const set of rest.slice(groupIndex)) out.push({ kind: "set", set });
  return out;
}