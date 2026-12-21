/**
 * The contract every events reader follows. Adding a new kind of events source
 * (iCal subscription, Eventbrite, …) means writing one reader that implements
 * EventReader and registering it in readers/index.ts — storage, status, refresh,
 * edit and removal are shared and need no changes.
 */
import type { PriorRead } from '../pageFingerprint.ts';
/** The reader chosen for this source, and what the reading call is recorded against. */
export interface ReadOptions { model?: string | null; sourceId?: string | null; topicId?: string | null; /** the page's last accepted read, and whether to try one rung lower (text-read pages) */ lastGood?: unknown; stepDown?: boolean; /** a test or replay run of ours: recorded as a test */ test?: boolean }
export type EventSourceKind = 'whats_on_page' | 'calendar_feed' | 'ticket_shop';

export interface ReaderEvent {
  /** Stable identity of this event within its source (used for upserts and sticky removals). */
  key: string;
  title: string;
  start_date: string; // YYYY-MM-DD
  start_time: string | null; // HH:MM:SS
  end_time?: string | null;
  venue: string | null;
  url: string | null;
  description?: string | null;
  category?: string | null;
  /** Per-event credit; falls back to the source's name. */
  source_name?: string | null;
  /** Fuller address text for the location check only — never stored. */
  place?: string | null;
  /** The source marks it as online-only. */
  online?: boolean;
  /** Stated price; null when unknown. */
  price?: string | null;
  /** True only when the source says free. */
  is_free?: boolean | null;
  /** The source's own category label, for categorizeEvent(). */
  hint?: string | null;
  /** The listing's own picture (https); saved as a shrunk copy only if it passes eventImage.ts. */
  image?: string | null;
  /** The source's raw categories/tags, verbatim. */
  tags?: string[];
  /** Last day as published, only when later than start_date. */
  end_date?: string | null;
  /** The listing's own record id, when it has one; used as the key only on feeds with captions on. */
  stable_key?: string | null;
  /** First day of the current run (start_date is the next showing). */
  run_start?: string | null;
  /** The title the source gives in another language (copied, never generated). */
  source_subtitle?: string | null;
  /** The address this event was stored under before (other language edition), to keep the same row. */
  legacy_url?: string | null;
}

export interface ReaderResult {
  events: ReaderEvent[];
  method: string | null;
  /** Suggested name for the source, shown to readers. */
  name: string;
  error?: string | null;
  /** The read stopped early (a page failed): stored events it didn't see are kept. */
  partial?: boolean;
  /** Page unchanged since today's full read: no events returned, stored ones stand. */
  unchanged?: boolean;
  /** Fingerprint to remember after a successful text read. */
  fingerprint?: string | null;
  /** After a text read: the rung to start this page on next time, what the read listed, and how it went. */
  reader?: { model: string; flagged: boolean; failed: string[]; lastGood: unknown; triedStepDown?: boolean; steppedDown?: boolean; climbed: string[] };
}

export interface EventReader {
  kind: EventSourceKind;
  /** events.source_api value for rows from this reader. */
  sourceApi: string;
  /** events.external_id for a stored event. */
  externalId(sourceId: string, key: string): string;
  /** Does this address look like this kind of source? (cheap; may do one small fetch) */
  detect(url: string): Promise<boolean>;
  /** `prior` is this source's last full read; a reader may answer `unchanged` instead of reading again. */
  read(url: string, prior?: PriorRead | null, opts?: ReadOptions): Promise<ReaderResult>;
}
