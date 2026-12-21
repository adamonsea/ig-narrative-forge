/**
 * Checks on one reading of a text-read page, and the kinds of page (pure). Used by the model
 * ladder: a reading that fails a check sends the same page up one rung. No feed or source
 * knowledge: everything comes from the page text and the page's own last good read.
 */
import { normaliseForMatch } from './extract.ts';
import type { ListedEvent } from './readerChoice.ts';

/** What the last accepted reading of this page listed. */
export interface LastGoodRead { events: ListedEvent[]; runs?: boolean; at?: string }
export interface RawCandidate { title?: unknown; venue?: unknown }

/** Characters at which a page counts as long (the most the reader is sent). */
export const LONG_PAGE_CHARS = 24000;
export const SHORT_PAGE_CHARS = 6000;
/** History checks need this many upcoming events in the last good read to mean anything. */
export const HISTORY_MIN_EVENTS = 8;

const upcoming = (last: LastGoodRead | null | undefined, today: string) => (last?.events ?? []).filter((e) => e.start_date >= today);
const share = (list: ListedEvent[], pick: (e: ListedEvent) => unknown) => (list.length ? list.filter((e) => pick(e)).length / list.length : 0);
/** More than one, and more than a tenth: a single odd line never moves a page up. */
const tooMany = (n: number, of: number) => n >= 2 && n > of * 0.1;

export function parseLastGood(v: unknown): LastGoodRead | null {
  const o = v as { events?: unknown; runs?: unknown; at?: unknown } | null;
  if (!o || !Array.isArray(o.events)) return null;
  const events = o.events.filter((e): e is ListedEvent => !!e && typeof (e as ListedEvent).title === 'string' && typeof (e as ListedEvent).start_date === 'string')
    .map((e) => ({ title: e.title, start_date: e.start_date, start_time: e.start_time ?? null, venue: e.venue ?? null }));
  return { events, runs: o.runs === true, ...(typeof o.at === 'string' ? { at: o.at } : {}) };
}

/**
 * Whether an empty reading counts as a failed one. Nothing found is quiet, not a failure: it only
 * fails when the last good read listed events still to come (a drop), or the page has no good read yet.
 */
export function emptyIsFailure(found: number, last: LastGoodRead | null | undefined, today: string): boolean {
  if (found > 0) return false;
  return !last || upcoming(last, today).length > 0;
}

/** Kinds of page, known before it is read. */
export function readerKinds(textLength: number, last: LastGoodRead | null | undefined): string[] {
  const kinds = [textLength >= LONG_PAGE_CHARS ? 'page:long' : textLength < SHORT_PAGE_CHARS ? 'page:short' : 'page:medium'];
  if (!last) return [...kinds, 'first_read'];
  if (new Set(last.events.map((e) => normaliseForMatch(e.venue ?? '')).filter(Boolean)).size >= 5) kinds.push('venues:many');
  if (last.events.length > 30) kinds.push('events:many');
  if (last.runs) kinds.push('dates:runs');
  return kinds;
}

/** Names of the checks this reading fails; empty = passes. `raw` is what the model listed, `events` what survived the page check. */
export function readerCheckFailures(read: { raw: RawCandidate[]; events: ListedEvent[] }, pageText: string, last: LastGoodRead | null | undefined, today: string): string[] {
  const failed: string[] = [];
  const lines = pageText.split('\n').map(normaliseForMatch);
  const page = normaliseForMatch(pageText);
  const titles = read.raw.map((c) => normaliseForMatch(String(c.title ?? ''))).filter((t) => t.length >= 3);
  if (tooMany(titles.filter((t) => !lines.some((l) => l.includes(t))).length, titles.length)) failed.push('titles_not_on_one_line');
  const venues = read.raw.map((c) => normaliseForMatch(String(c.venue ?? ''))).filter(Boolean);
  if (tooMany(venues.filter((v) => !page.includes(v)).length, venues.length)) failed.push('venues_not_on_page');

  const before = upcoming(last, today);
  if (last && !read.events.length && before.length) failed.push('empty');
  if (before.length < HISTORY_MIN_EVENTS) return failed;
  const n = read.events.length;
  if (n && (n < before.length * 0.6 || n > before.length * 2)) failed.push('count_changed');
  if (n >= 5) {
    if (share(read.events, (e) => e.venue) < share(before, (e) => e.venue) - 0.15) failed.push('fewer_venues');
    if (share(read.events, (e) => e.start_time) < share(before, (e) => e.start_time) - 0.15) failed.push('fewer_times');
  }
  // Events also in the last good read keep their title, time and venue
  const t = (e: ListedEvent) => normaliseForMatch(e.title);
  const where = (e: ListedEvent) => `${(e.start_time ?? '').slice(0, 5)}|${normaliseForMatch(e.venue ?? '')}`;
  let changed = 0;
  for (const old of before) {
    const sameDay = read.events.filter((e) => e.start_date === old.start_date);
    const byTitle = sameDay.filter((e) => t(e) === t(old));
    if (byTitle.length) { if (!byTitle.some((e) => where(e) === where(old))) changed++; continue; }
    // Same day, time and place under another title: the title was reworded
    if ((old.start_time || old.venue) && sameDay.some((e) => where(e) === where(old) && (t(e).includes(t(old)) || t(old).includes(t(e))))) changed++;
  }
  if (tooMany(changed, before.length)) failed.push('details_changed');
  return failed;
}

/** Checks that compare with the last good read: failing these on every rung means the page changed, not the reader. */
export const HISTORY_CHECKS = ['empty', 'count_changed', 'fewer_venues', 'fewer_times', 'details_changed'];
