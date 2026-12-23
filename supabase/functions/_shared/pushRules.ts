/**
 * Reader notifications: the rules, with no IO (tested in src/test/pushRules.test.ts).
 * IO lives in pushSend.ts. Callers: automated-roundup-notifier (the only sender of daily and
 * weekly), send-story-notification (story and owner test), save-push-subscription.
 *
 * Found 23 Dec 2026: every send answered 403 because the app subscribed readers with a
 * different public key from the one the server signs with. The server pair is the single
 * truth; readers get the key from save-push-subscription (action "key").
 */
export type RoundupType = 'daily' | 'weekly';

export const PUSH = {
  /** A roundup is announced only if it was made this recently. */
  windowHours: { daily: 24, weekly: 36 } as Record<RoundupType, number>,
  /** Seconds the push service keeps trying a sleeping device. */
  ttl: { daily: 12 * 3600, weekly: 24 * 3600, story: 12 * 3600, test: 300 },
  parallel: 5,
  timeoutMs: 10_000,
  retryCapMs: 5_000,
  headlineMax: 110,
} as const;

export interface RoundupRow {
  id: string;
  roundup_type: string;
  period_start: string;
  created_at: string;
  is_published: boolean;
  story_ids: string[] | null;
  slide_data?: unknown;
}

/** Newest published roundup of this type, made inside the window, with a story. Else nothing. */
export function pickRoundup(rows: RoundupRow[], type: RoundupType, nowMs: number): RoundupRow | null {
  const windowMs = PUSH.windowHours[type] * 3600_000;
  const ok = rows.filter((r) => {
    const made = Date.parse(r.created_at);
    return r.roundup_type === type && r.is_published === true && (r.story_ids?.length ?? 0) > 0
      && Number.isFinite(made) && made <= nowMs && nowMs - made <= windowMs;
  });
  ok.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return ok[0] ?? null;
}

/** The roundup's own page: /@handle/daily/2026-12-22 or /@handle/weekly/2026-12-14. */
export function roundupUrl(base: string, slug: string, type: RoundupType, periodStart: string): string {
  const day = new Date(periodStart).toISOString().slice(0, 10);
  return `${base.replace(/\/+$/, '')}/@${slug}/${type}/${day}`;
}

/** The feed's square PNG; that address already handles SVG uploads and feeds with no icon. */
export const feedIconUrl = (base: string, slug: string) => `${base.replace(/\/+$/, '')}/@${slug}/install-icon-192.png`;

const plain = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();

/** First story headline in the roundup's slides. */
export function leadHeadline(slideData: unknown): string {
  if (!Array.isArray(slideData)) return '';
  for (const s of slideData) {
    if (s && typeof s === 'object' && (s as Record<string, unknown>)['type'] === 'story_preview') {
      const t = plain((s as Record<string, unknown>)['content']);
      if (t) return t;
    }
  }
  return '';
}

/** "Headline" for one story, "Headline and 4 more stories" for five. The count is the true one. */
export function pushText(headline: string, storyCount: number): string {
  let h = plain(headline);
  if (h.length > PUSH.headlineMax) h = `${h.slice(0, PUSH.headlineMax - 1).replace(/\s+\S*$/, '')}…`;
  const more = Math.max(0, Math.floor(storyCount) - 1);
  if (!h) return more > 0 ? `${more + 1} stories` : '';
  if (more === 0) return h;
  return `${h} and ${more} more ${more === 1 ? 'story' : 'stories'}`;
}

export interface PushPayload { title: string; body: string; icon: string; url: string; topic: string; timestamp: number }

/** What the device shows. No badge: Android draws a coloured badge as a white square. */
export function buildPayload(o: { feedName: string; body: string; url: string; icon: string; nowMs: number }): PushPayload {
  const name = plain(o.feedName).slice(0, 80);
  return { title: name, body: o.body, icon: o.icon, url: o.url, topic: name, timestamp: o.nowMs };
}

export type Outcome = 'sent' | 'gone' | 'ours' | 'retry' | 'failed';

/** 404/410: the device has gone. 401/403: our fault, never the reader's. 429/5xx: try once more. */
export function outcomeFor(status: number): Outcome {
  if (status >= 200 && status < 300) return 'sent';
  if (status === 404 || status === 410) return 'gone';
  if (status === 401 || status === 403) return 'ours';
  if (status === 429 || (status >= 500 && status < 600)) return 'retry';
  return 'failed';
}

/** How long to wait before the one retry, honouring Retry-After (seconds or a date), capped. */
export function retryWaitMs(retryAfter: string | null | undefined, nowMs: number): number {
  const cap = PUSH.retryCapMs;
  if (!retryAfter) return 1000;
  const secs = Number(retryAfter);
  if (Number.isFinite(secs)) return Math.min(cap, Math.max(0, secs * 1000));
  const at = Date.parse(retryAfter);
  return Number.isFinite(at) ? Math.min(cap, Math.max(0, at - nowMs)) : 1000;
}

/** A usable VAPID subject: stray spaces removed; anything still wrong falls back. */
export function cleanSubject(raw: string | null | undefined, fallback: string): string {
  const s = String(raw ?? '').replace(/\s+/g, '');
  if (/^mailto:[^@<>]+@[^@<>]+\.[^@<>]+$/.test(s) || /^https:\/\/[^/]+\.[^/]+/.test(s)) return s;
  return fallback;
}

/** The once-only claim: a second claim of the same feed, type and roundup is refused by the database. */
export function claimOutcome(errorCode: string | null | undefined): 'claimed' | 'already' | 'failed' {
  if (!errorCode) return 'claimed';
  return errorCode === '23505' ? 'already' : 'failed';
}

export interface DeviceProof { endpoint: string; auth: string }
export interface StoredSub { endpoint?: string; keys?: { p256dh?: string; auth?: string } }

/** A device proves a row is its own with both its endpoint and its auth secret. */
export function ownsDevice(stored: StoredSub | null | undefined, proof: DeviceProof): boolean {
  const a = stored?.keys?.auth, e = stored?.endpoint;
  return typeof a === 'string' && typeof e === 'string' && a.length > 0 && e === proof.endpoint && a === proof.auth;
}

export interface Device { ids: string[]; sub: StoredSub }

/** One entry per device, however many rows hold it. Rows without a full subscription are dropped. */
export function distinctDevices(rows: { id: string; push_subscription: StoredSub | null }[]): Device[] {
  const by = new Map<string, Device>();
  for (const r of rows) {
    const s = r.push_subscription;
    if (!s?.endpoint || !s.keys?.p256dh || !s.keys?.auth) continue;
    const d = by.get(s.endpoint);
    if (d) d.ids.push(r.id); else by.set(s.endpoint, { ids: [r.id], sub: s });
  }
  return [...by.values()];
}

export interface SendAnswer { status: number; retryAfter?: string | null }
export interface BatchResult {
  devices: number; delivered: number; gone: number; failed: number;
  /** Row ids whose device has gone (404/410) and may be switched off. */
  goneIds: string[];
  /** Counts by status code only. Never endpoints, keys or emails. */
  statuses: Record<string, number>;
  /** True when a 401/403 stopped the batch: our fault, no reader row is touched. */
  stopped: boolean;
}

/** One send per device, a few at a time, one retry on 429/5xx, stop on 401/403. */
export async function runBatch(
  devices: Device[],
  sendOne: (d: Device) => Promise<SendAnswer>,
  o: { sleep?: (ms: number) => Promise<void>; now?: () => number; parallel?: number } = {},
): Promise<BatchResult> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? (() => Date.now());
  const size = Math.max(1, o.parallel ?? PUSH.parallel);
  const res: BatchResult = { devices: devices.length, delivered: 0, gone: 0, failed: 0, goneIds: [], statuses: {}, stopped: false };
  const attempt = async (d: Device): Promise<SendAnswer> => {
    try { return await sendOne(d); } catch { return { status: 0 }; }
  };
  for (let i = 0; i < devices.length && !res.stopped; i += size) {
    await Promise.all(devices.slice(i, i + size).map(async (d) => {
      let a = await attempt(d);
      if (outcomeFor(a.status) === 'retry') { await sleep(retryWaitMs(a.retryAfter, now())); a = await attempt(d); }
      const out = outcomeFor(a.status);
      res.statuses[String(a.status)] = (res.statuses[String(a.status)] ?? 0) + 1;
      if (out === 'sent') res.delivered++;
      else if (out === 'gone') { res.gone++; res.goneIds.push(...d.ids); }
      else { res.failed++; if (out === 'ours') res.stopped = true; }
    }));
  }
  const left = res.devices - (res.delivered + res.gone + res.failed);
  if (left > 0) { res.failed += left; res.statuses['not_sent'] = left; }
  return res;
}

/** Alert when a run had devices and delivered none, or over half failed for a reason other than gone. */
export function shouldAlert(r: { devices: number; delivered: number; failed: number }): boolean {
  if (r.devices <= 0) return false;
  return r.delivered === 0 || r.failed * 2 > r.devices;
}

/** Which stored types a wanted type matches (older rows say "story" for instant). */
export function matchesType(row: { notification_type?: string | null; frequency?: string | null }, want: 'instant' | RoundupType): boolean {
  const t = String(row.notification_type || row.frequency || '').toLowerCase();
  return want === 'instant' ? t === 'instant' || t === 'story' : t === want;
}

export interface PushSendRow { devices: number; delivered: number; failed: number; claimed_at: string; finished_at: string | null }

/** Runs worth an email: delivered none, over half failed (not counting gone), or claimed over an hour ago and never finished. */
export function pushTrouble(rows: PushSendRow[], nowMs: number): { failed: PushSendRow[]; stuck: PushSendRow[] } {
  return {
    failed: rows.filter((r) => !!r.finished_at && shouldAlert(r)),
    stuck: rows.filter((r) => !r.finished_at && nowMs - Date.parse(r.claimed_at) > 3600_000),
  };
}

/** The weekly email's button: the roundup being sent, by its own period_start; with none found, the feed's page, never a guess. */
export function weeklyBriefingUrl(base: string, slug: string, roundup: Pick<RoundupRow, 'period_start'> | null): string {
  return roundup ? roundupUrl(base, slug, 'weekly', roundup.period_start) : `${base.replace(/\/+$/, '')}/@${slug}`;
}
