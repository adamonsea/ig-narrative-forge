/**
 * Which reader a text-read source uses (pure). A cheaper reader is only chosen when it lists
 * exactly what the reference reader (astra) lists on the same page: same events, titles,
 * dates, times and venues, on two readings running. Tried cheapest first; no match → astra.
 */
import { normaliseForMatch } from './extract.ts';
import { LADDERS, type RungModel } from '../_shared/modelLadder.ts';

export type ReaderModel = RungModel;
/** The reading ladder, cheapest first (modelLadder.ts); its last rung is the reference reader. */
const READING: readonly ReaderModel[] = LADDERS.events_reading;
export const DEFAULT_READER: ReaderModel = READING[READING.length - 1]!;
/** Cheapest first. */
export const CHEAPER_READERS: ReaderModel[] = READING.slice(0, -1);
export const isReaderModel = (m: unknown): m is ReaderModel => READING.includes(m as ReaderModel);
/** A cheaper reader must list the same events this many times running before it is trusted with a source. */
export const MATCHING_RUNS = 2;

export interface ListedEvent { title: string; start_date: string; start_time: string | null; venue: string | null }

const key = (e: ListedEvent) => `${normaliseForMatch(e.title)}|${e.start_date}|${(e.start_time ?? '').slice(0, 5)}|${normaliseForMatch(e.venue ?? '')}`;

/** What differs between two readings of one page, as short lines (empty = identical). */
export function eventDifferences(reference: ListedEvent[], other: ListedEvent[]): string[] {
  const a = new Set(reference.map(key));
  const b = new Set(other.map(key));
  return [...[...a].filter((k) => !b.has(k)).map((k) => `missing ${k}`), ...[...b].filter((k) => !a.has(k)).map((k) => `extra ${k}`)];
}

export const sameEvents = (reference: ListedEvent[], other: ListedEvent[]) =>
  reference.length === other.length && eventDifferences(reference, other).length === 0;

/** `tries` in cheapest-first order; null events = that reader failed. An empty reference proves nothing. */
export function chooseReader(reference: ListedEvent[], tries: { model: ReaderModel; events: ListedEvent[] | null }[]): ReaderModel {
  if (!reference.length) return DEFAULT_READER;
  return tries.find((t) => t.events && sameEvents(reference, t.events))?.model ?? DEFAULT_READER;
}
