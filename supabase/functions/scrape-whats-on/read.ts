/** Fetching and reading a what's-on page (network side). Rules live in extract.ts. */
import {
  type WhatsOnEvent, type WhatsOnMethod, extractJsonLdEvents, findCalendarFeedLinks, parseIcs, googleCalendarFeedUrl,
  parseJsonFeed, htmlToText, verifyTextCandidates, anchorLinks, upcomingUnique, robotsAllows,
  pageName, londonToday,
} from './extract.ts';
import { siteScriptUrls, inlineScripts, findDataEndpoints, wpRestBase, wpEventLists } from './pageData.ts';
import { englishEdition, mergeEnglishEdition } from './translations.ts';
import { textCandidates, READER_MAX_CHARS, type ReadMeta } from './textReader.ts';
import { CHEAPER_READERS, DEFAULT_READER, MATCHING_RUNS, chooseReader, eventDifferences, isReaderModel, sameEvents, type ListedEvent, type ReaderModel } from './readerChoice.ts';
import { canSkipRead, pageFingerprint, type PriorRead } from './pageFingerprint.ts';

const USER_AGENT = 'Mozilla/5.0 (compatible; CuratrEvents/1.0; +https://curatr.pro)';
const FETCH_TIMEOUT_MS = 15000;
const MAX_BYTES = 4_000_000;
export const DAYS_AHEAD = 90;

// ---------- fetching ----------

export function isPublicHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return false;
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '[::1]') return false;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
    if (h === 'metadata.google.internal') return false;
    return true;
  } catch {
    return false;
  }
}

async function fetchText(
  url: string, accept: string,
  opts: { method?: 'GET' | 'POST'; body?: string; headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<{ ok: boolean; status: number; type: string; text: string; finalUrl: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      body: opts.body,
      headers: { 'User-Agent': USER_AGENT, Accept: accept, ...(opts.headers ?? {}) },
      redirect: 'follow',
      signal: controller.signal,
    });
    const buf = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder().decode(buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf);
    return { ok: res.ok, status: res.status, type: res.headers.get('content-type') || '', text, finalUrl: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

const robotsCache = new Map<string, string | null>();
export async function allowedByRobots(url: string): Promise<boolean> {
  // Google publishes public calendars' ical feeds for subscribing apps; its robots.txt is for web pages.
  if (/^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/]+\/public\/basic\.ics$/.test(url)) return true;
  const origin = new URL(url).origin;
  if (!robotsCache.has(origin)) {
    try {
      const r = await fetchText(`${origin}/robots.txt`, 'text/plain');
      robotsCache.set(origin, r.ok && !/html/i.test(r.type) ? r.text : null);
    } catch {
      robotsCache.set(origin, null);
    }
  }
  return robotsAllows(robotsCache.get(origin) ?? null, url);
}

// ---------- text fallback ----------

export { faultDetail } from './textReader.ts';

/** One reading of a page's text by one reader, checked against the whole page. */
async function listEvents(html: string, text: string, url: string, today: string, model: ReaderModel, meta: ReadMeta): Promise<{ events: WhatsOnEvent[]; candidates: number } | { fault: string }> {
  const candidates = await textCandidates(text, url, model, meta);
  if (!Array.isArray(candidates)) return candidates;
  const verified = verifyTextCandidates(candidates as never[], text, url, today, anchorLinks(html, url));
  const events = upcomingUnique(verified, today, DAYS_AHEAD);
  console.log(`text reader (${model}) ${url}: ${candidates.length} candidates, ${verified.length} verified, ${events.length} upcoming`);
  return { events, candidates: candidates.length };
}

export interface ReaderComparison {
  chosen: ReaderModel;
  /** Characters of page text sent to each reader. */
  chars: number;
  reference: ListedEvent[];
  tries: { model: ReaderModel; count: number | null; differences: string[] }[];
  error?: string;
}

/**
 * Read one text page with the reference reader and the cheaper ones, and pick the cheapest that
 * lists exactly the same events. Nothing is saved; the caller stores the choice.
 */
export async function compareReaders(url: string, meta: ReadMeta = {}): Promise<ReaderComparison> {
  const none = (error: string): ReaderComparison => ({ chosen: DEFAULT_READER, chars: 0, reference: [], tries: [], error });
  if (!isPublicHttpUrl(url) || !(await allowedByRobots(url))) return none('not readable');
  let page;
  try { page = await fetchText(url, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'); } catch { return none('no response'); }
  if (!page.ok) return none(`status ${page.status}`);
  const today = londonToday();
  const text = htmlToText(page.text);
  const chars = Math.min(text.length, READER_MAX_CHARS);
  const listed = (r: Awaited<ReturnType<typeof listEvents>>): ListedEvent[] | null =>
    'fault' in r ? null : r.events.map((e) => ({ title: e.title, start_date: e.start_date, start_time: e.start_time, venue: e.venue }));
  const read = async (model: ReaderModel) => listed(await listEvents(page.text, text, page.finalUrl, today, model, meta));
  // The first cheaper reader runs alongside the reference; the next only if the one before doesn't match
  const [ref, first] = await Promise.all([listEvents(page.text, text, page.finalUrl, today, DEFAULT_READER, meta), read(CHEAPER_READERS[0]!)]);
  const reference = listed(ref);
  if (!reference) return { ...none('reference reader failed'), chars };
  const tries: { model: ReaderModel; events: ListedEvent[] | null }[] = [];
  for (const model of CHEAPER_READERS) {
    let events = model === CHEAPER_READERS[0] ? first : await read(model);
    // One matching reading can be luck: it has to match again before the source is handed over
    for (let run = 1; run < MATCHING_RUNS && events && sameEvents(reference, events); run++) events = await read(model);
    tries.push({ model, events });
    if (!reference.length || chooseReader(reference, tries) !== DEFAULT_READER) break;
  }
  return {
    chosen: chooseReader(reference, tries), chars, reference,
    tries: tries.map((t) => ({ model: t.model, count: t.events?.length ?? null, differences: t.events ? eventDifferences(reference, t.events) : ['failed'] })),
  };
}

// ---------- the page's own calendar data ----------

const DATA_TIMEOUT_MS = 8000;

async function jsonFrom(url: string, pageUrl: string, method: 'GET' | 'POST'): Promise<unknown | null> {
  try {
    const r = await fetchText(url, 'application/json, text/javascript, */*;q=0.1', {
      method,
      body: method === 'POST' ? '{}' : undefined,
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        Referer: pageUrl,
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      timeoutMs: DATA_TIMEOUT_MS,
    });
    if (!r.ok || !/^\s*[[{]/.test(r.text)) return null;
    return JSON.parse(r.text);
  } catch {
    return null;
  }
}

/**
 * Listings widgets that fill an empty page after it opens: find the data address in
 * the site's own scripts and read it the way the page does (GET, then an empty POST).
 */
export async function readPageData(html: string, pageUrl: string, name: string, today: string): Promise<WhatsOnEvent[]> {
  const scriptUrls = siteScriptUrls(html, pageUrl);
  const scripts = await Promise.all(scriptUrls.map(async (u) => {
    if (!(await allowedByRobots(u))) return '';
    try {
      const r = await fetchText(u, '*/*', { timeoutMs: DATA_TIMEOUT_MS });
      return r.ok ? r.text.slice(0, 1_000_000) : '';
    } catch { return ''; }
  }));
  const endpoints = findDataEndpoints([inlineScripts(html), ...scripts], html, pageUrl)
    .filter((u) => isPublicHttpUrl(u));

  // A WordPress site's own events list (named in its data index) comes first
  const wp = await readWordPressEvents(html, pageUrl, name, today);
  if (wp.length) return wp;
  if (!endpoints.length) return [];

  const results = await Promise.all(endpoints.map(async (u) => {
    if (!(await allowedByRobots(u))) return [];
    for (const method of ['GET', 'POST'] as const) {
      const data = await jsonFrom(u, pageUrl, method);
      if (data === null) continue;
      const events = upcomingUnique(parseJsonFeed(data, pageUrl, name), today, DAYS_AHEAD);
      if (events.length) return events;
    }
    return [];
  }));
  // Endpoints are ordered most-likely first; take the first that gave real events
  const best = results.find((e) => e.length) ?? [];
  console.log(`page data ${pageUrl}: ${endpoints.length} addresses tried, ${best.length} upcoming events`);
  return best;
}

const WP_MAX_PAGES = 4;
/** A two-language site reads its whole list (the page language leads), so nothing drops off the end. */
const WP_MAX_PAGES_BILINGUAL = 12;
const WP_MAX_EVENTS_BILINGUAL = 600;

/** Reads that stopped early (a page failed): the store step then keeps what it didn't see. */
export const partialReads = new WeakSet<WhatsOnEvent[]>();

async function readWpList(list: string, pageUrl: string, name: string, maxPages: number, paced = false, needFirst = false): Promise<{ events: WhatsOnEvent[]; complete: boolean }> {
  if (!(await allowedByRobots(list))) return { events: [], complete: false };
  const all: WhatsOnEvent[] = [];
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  for (let page = 1; page <= maxPages; page++) {
    const u = new URL(list);
    if (page > 1) u.searchParams.set('page', String(page));
    if (paced && page > 1) await wait(1200); // the site rate-limits quick page runs
    let data = await jsonFrom(u.toString(), pageUrl, 'GET');
    // Busy sites (behind Cloudflare) sometimes refuse one page: wait and try twice more
    for (let t = 0; paced && data === null && t < 2; t++) {
      await wait(3000 * (t + 1));
      data = await jsonFrom(u.toString(), pageUrl, 'GET');
    }
    if (data === null) return { events: all, complete: page > 1 ? false : false };
    all.push(...parseJsonFeed(data, pageUrl, name, { startOnly: true }));
    // A list that might not carry event dates at all is dropped after one page
    if (needFirst && page === 1 && !all.length) return { events: [], complete: true };
    if (!Array.isArray(data) || data.length < 50) return { events: all, complete: true };
  }
  return { events: all, complete: false };
}

/** WordPress events lists: read the site's data index, then up to four pages of 50 from each list. */
async function readWordPressEvents(html: string, pageUrl: string, name: string, today: string): Promise<WhatsOnEvent[]> {
  const base = wpRestBase(html, pageUrl);
  if (!base || !isPublicHttpUrl(base) || !(await allowedByRobots(base))) return [];
  const index = await jsonFrom(base, pageUrl, 'GET') as { routes?: Record<string, unknown> } | null;
  const lists = wpEventLists(Object.keys(index?.routes ?? {}), base, pageUrl);
  const bilingual = englishEdition(html);
  for (const list of lists) {
    const main = await readWpList(list, pageUrl, name, bilingual ? WP_MAX_PAGES_BILINGUAL : WP_MAX_PAGES, bilingual);
    let events = upcomingUnique(main.events, today, DAYS_AHEAD, bilingual ? WP_MAX_EVENTS_BILINGUAL : 200);
    let complete = main.complete;
    if (bilingual && events.length) {
      const en = new URL(list);
      en.searchParams.set('lang', 'en');
      const enRead = await readWpList(en.toString(), pageUrl, name, WP_MAX_PAGES_BILINGUAL, true);
      complete = complete && enRead.complete;
      const english = upcomingUnique(enRead.events, today, DAYS_AHEAD, WP_MAX_EVENTS_BILINGUAL);
      // Same ids back = the site ignored lang=en (no separate edition): nothing to merge
      const ptIds = new Set(events.map((e) => e.source_id).filter(Boolean));
      const separate = english.length > 0 && !english.some((e) => e.source_id && ptIds.has(e.source_id));
      const merged = separate ? mergeEnglishEdition(events, english) : { events, matched: 0, dropped: 0, kept: 0 };
      console.log(`english edition ${list}: ${merged.matched} matched, ${merged.dropped} repeats dropped, ${merged.kept} English-only kept`);
      events = merged.events;
    }
    console.log(`wordpress events ${list}: ${events.length} upcoming${bilingual && !complete ? ' (read stopped early)' : ''}`);
    if (bilingual && !complete) partialReads.add(events);
    if (events.length) return events;
  }
  // The site's own "event" post list, kept only when its entries carry a start date of their own
  // (a start field, never the publish date); read after the named lists above found nothing.
  const core = Object.keys(index?.routes ?? {}).find((r) => /^\/wp\/v2\/events?$/i.test(r));
  if (core) {
    const u = new URL(base + core.replace(/^\//, ''));
    u.searchParams.set('per_page', '50');
    const read = await readWpList(u.toString(), pageUrl, name, WP_MAX_PAGES, false, true);
    const events = upcomingUnique(read.events, today, DAYS_AHEAD);
    console.log(`wordpress event posts ${u}: ${events.length} upcoming`);
    if (events.length) return events;
  }
  return [];
}

// ---------- reading a page ----------

export interface ReadResult {
  events: WhatsOnEvent[];
  method: WhatsOnMethod | null;
  name: string;
  error?: string;
  candidates?: number;
  /** The read stopped early; events it didn't see are kept, not dropped. */
  partial?: boolean;
  /** The page text is the same as at today's earlier full read: nothing was read, stored events stand. */
  unchanged?: boolean;
  /** Fingerprint of the cleaned page text after a successful text read. */
  fingerprint?: string;
}

/** `model` is the reader chosen for this source (empty = the reference reader). */
export interface ReadOptions extends ReadMeta { model?: string | null }

async function readFeed(url: string, text: string, type: string, today: string): Promise<{ events: WhatsOnEvent[]; method: WhatsOnMethod } | null> {
  if (/text\/calendar/i.test(type) || /^\s*BEGIN:VCALENDAR/i.test(text)) {
    return { events: upcomingUnique(parseIcs(text, url), today, DAYS_AHEAD), method: 'ical' };
  }
  if (/json/i.test(type) || /^\s*[[{]/.test(text)) {
    try {
      return { events: upcomingUnique(parseJsonFeed(JSON.parse(text), url), today, DAYS_AHEAD), method: 'json' };
    } catch {
      return null;
    }
  }
  return null;
}

export async function readWhatsOn(pasted: string, prior?: PriorRead | null, opts: ReadOptions = {}): Promise<ReadResult> {
  // A Google Calendar link (embed, share or ical) reads from that calendar's public feed
  const url = googleCalendarFeedUrl(pasted) ?? pasted;
  const isGoogle = url !== pasted || /calendar\.google\.com\/calendar\/ical\//.test(url);
  const today = londonToday();
  const fallbackName = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } })();

  if (!isPublicHttpUrl(url)) return { events: [], method: null, name: fallbackName, error: 'That address can’t be read.' };
  if (!(await allowedByRobots(url))) {
    return { events: [], method: null, name: fallbackName, error: 'This site asks automated readers not to visit that page, so we won’t read it.' };
  }

  let page;
  try {
    page = await fetchText(url, 'text/html,application/xhtml+xml,text/calendar,application/json;q=0.9,*/*;q=0.5');
  } catch {
    return { events: [], method: null, name: fallbackName, error: 'The page didn’t respond.' };
  }
  if (!page.ok) {
    if (isGoogle && (page.status === 403 || page.status === 404)) {
      return { events: [], method: null, name: 'Google Calendar', error: 'This Google Calendar isn’t public. Its owner can turn on “Make available to public” in Google Calendar settings.' };
    }
    return { events: [], method: null, name: fallbackName, error: `The page returned an error (${page.status}).` };
  }

  // The pasted URL might itself be a calendar feed
  const direct = await readFeed(page.finalUrl, page.text, page.type, today);
  if (direct) {
    const calName = page.text.match(/^X-WR-CALNAME:(.+)$/m)?.[1]?.trim().replace(/\\([,;\\])/g, '$1');
    return { ...direct, name: (calName && calName.slice(0, 120)) || (isGoogle ? 'Google Calendar' : fallbackName) };
  }

  const html = page.text;
  const name = pageName(html, page.finalUrl);

  // 1. schema.org/Event
  const ld = upcomingUnique(extractJsonLdEvents(html, page.finalUrl), today, DAYS_AHEAD);
  if (ld.length) return { events: ld, method: 'jsonld', name };

  // 2. iCal / JSON calendar feed advertised by the page
  for (const feedUrl of findCalendarFeedLinks(html, page.finalUrl)) {
    if (!isPublicHttpUrl(feedUrl) || !(await allowedByRobots(feedUrl))) continue;
    try {
      const feed = await fetchText(feedUrl, 'text/calendar,application/json;q=0.9,*/*;q=0.5');
      if (!feed.ok) continue;
      const parsed = await readFeed(feed.finalUrl, feed.text, feed.type, today);
      if (parsed?.events.length) return { ...parsed, name };
    } catch { /* try next */ }
  }

  // 3. the page's own calendar data (listings loaded after the page opens)
  try {
    const fromData = await readPageData(html, page.finalUrl, name, today);
    if (fromData.length) return { events: fromData, method: 'json', name, ...(partialReads.has(fromData) ? { partial: true } : {}) };
  } catch (e) {
    console.warn('Page data step failed', e instanceof Error ? e.message : e);
  }

  // 4. plain-text fallback: keep only events whose date text is on the page
  const text = htmlToText(html);
  if (text.length < 80) return { events: [], method: null, name };
  const fingerprint = await pageFingerprint(text);
  if (canSkipRead(prior, fingerprint)) {
    console.log(`text fallback ${page.finalUrl}: ${prior?.fingerprint === fingerprint ? 'unchanged since' : 'already had'} today's read, skipped`);
    return { events: [], method: 'text', name, unchanged: true, fingerprint };
  }
  const meta = { sourceId: opts.sourceId ?? null, topicId: opts.topicId ?? null };
  let model: ReaderModel = isReaderModel(opts.model) ? opts.model : DEFAULT_READER;
  let read = await listEvents(html, text, page.finalUrl, today, model, meta);
  // A cheaper reader that fails or finds nothing hands the page to the reference reader
  if (model !== DEFAULT_READER && ('fault' in read || !read.events.length)) {
    console.log(`text reader ${page.finalUrl}: ${model} ${'fault' in read ? 'failed' : 'found nothing'}, reading with ${DEFAULT_READER}`);
    model = DEFAULT_READER;
    read = await listEvents(html, text, page.finalUrl, today, model, meta);
  }
  if ('fault' in read) return { events: [], method: null, name, error: read.fault };
  return { events: read.events, method: read.events.length ? 'text' : null, name, candidates: read.candidates, fingerprint };
}

