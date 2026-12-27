/**
 * Posting a feed's new stories to its own Slack channel: pure rules, no I/O except the one post helper.
 * The address is a secret: it never appears in a view, a log line or an error. Re-exported in
 * src/lib/slackRules.ts; checked by src/test/slackSend.test.ts.
 */
import { itemAgeHours } from './autopilotAge.ts';

export const SLACK = {
  timeoutMs: 8000,
  maxAgeHours: 72,
  listSize: 10,
  guide: 'https://api.slack.com/messaging/webhooks',
  gone: 'Slack says this address no longer exists',
} as const;
export const SLACK_FAILED_MESSAGE = 'Slack send failed';

/** Only Slack's own incoming-webhook addresses are accepted. */
export function isSlackWebhook(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 300 || !v.startsWith('https://hooks.slack.com/services/')) return false;
  let u: URL;
  try { u = new URL(v); } catch { return false; }
  return u.protocol === 'https:' && u.hostname === 'hooks.slack.com' && !u.port && !u.username && !u.password
    && !u.search && !u.hash && /^\/services\/[A-Za-z0-9/_-]+$/.test(u.pathname);
}

export interface SlideText { slide_number: number; content: string | null }
const strip = (t: string | null | undefined) => (t || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/** A story's headline and summary as RSS and Slack give them: first slide, then the rest cut at a sentence. */
export function storyText(slides: SlideText[] | null | undefined, title: string | null | undefined): { headline: string; summary: string } {
  const sorted = (slides ?? []).slice().sort((x, y) => x.slide_number - y.slide_number);
  const headline = strip(sorted[0]?.content) || title || 'Untitled story';
  const description = sorted.slice(1).map((sl) => strip(sl.content)).filter(Boolean).join(' ');
  const cut = description.length > 600 ? description.slice(0, 600) : description;
  const end = cut.length < description.length ? cut.lastIndexOf('. ') : -1;
  return { headline, summary: end > 200 ? cut.slice(0, end + 1) : cut };
}

/** Curatr's own pictures only: made by Curatr, in our storage, never a publisher photo copy. */
export function ownPicture(cover: string | null | undefined, generatedAt: string | null | undefined, supabaseUrl: string): string | null {
  return cover && generatedAt && cover.startsWith(`${supabaseUrl}/storage/`) && !/\/publisher-\d+\./.test(cover) ? cover : null;
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export interface SlackMessage { text: string; blocks: Record<string, unknown>[] }

export function storyMessage(s: { headline: string; summary: string; image: string | null; source: string | null; feedName: string; url: string }): SlackMessage {
  const blocks: Record<string, unknown>[] = [];
  if (s.image) blocks.push({ type: 'image', image_url: s.image, alt_text: s.headline.slice(0, 1900) });
  blocks.push({ type: 'section', text: { type: 'mrkdwn', text: `*${esc(s.headline).slice(0, 2900)}*` } });
  if (s.summary) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: esc(s.summary).slice(0, 2900) } });
  if (s.source) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: `From ${esc(s.source)}` }] });
  blocks.push({ type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: `Read on ${s.feedName}`.slice(0, 75) }, url: s.url }] });
  return { text: s.headline, blocks };
}

export function testMessage(feedName: string, url: string, image: string | null = null): SlackMessage {
  return {
    text: `Test from ${feedName}`,
    blocks: [
      ...(image ? [{ type: 'image', image_url: image, alt_text: `A recent picture from ${feedName}`.slice(0, 1900) }] : []),
      { type: 'section', text: { type: 'mrkdwn', text: `*Test from ${esc(feedName)}*` } },
      { type: 'section', text: { type: 'mrkdwn', text: 'New stories will appear here as they are published.' } },
      { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: `Read on ${feedName}`.slice(0, 75) }, url }] },
    ],
  };
}

export interface SlackResult { ok: boolean; gone: boolean; detail: string; tries: number }
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** One post: 8-second limit, one retry when Slack is slow or down. A refused picture is sent again without it. */
export async function postToSlack(url: string, message: SlackMessage, fetchImpl: Fetch = fetch, timeoutMs: number = SLACK.timeoutMs): Promise<SlackResult> {
  let payload = message, tries = 0, retried = false, detail = 'Slack could not be reached';
  for (;;) {
    tries++;
    let status = 0, body = '';
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctl.signal });
      status = r.status;
      body = (await r.text()).slice(0, 200);
    } catch {
      detail = ctl.signal.aborted ? 'Slack did not answer in time' : 'Slack could not be reached';
    } finally { clearTimeout(timer); }
    if (status >= 200 && status < 300) return { ok: true, gone: false, detail: 'Sent', tries };
    if (status === 404 || status === 410 || /no_service|channel_is_archived/.test(body)) return { ok: false, gone: true, detail: SLACK.gone, tries };
    if (status === 400 && /invalid_blocks/.test(body) && payload.blocks.some((b) => b['type'] === 'image')) {
      payload = { ...payload, blocks: payload.blocks.filter((b) => b['type'] !== 'image') };
      continue;
    }
    if ((status === 0 || status === 429 || status >= 500) && !retried) { retried = true; continue; }
    if (status) detail = `Slack refused the message (${status}${/^[a-z_]+$/.test(body.trim()) ? `, ${body.trim()}` : ''})`;
    return { ok: false, gone: false, detail, tries };
  }
}

/** Why a queued story is not sent, or null when it should go. */
export function skipReason(i: {
  enabled: boolean; enabledAt: string | null; queuedAt: string; live: boolean;
  sourceDate?: string | null | undefined; arrival?: string | null | undefined; now: number;
}): string | null {
  if (!i.enabled) return 'Slack was off';
  if (i.enabledAt && Date.parse(i.queuedAt) < Date.parse(i.enabledAt)) return 'Published before Slack was switched on';
  if (!i.live) return 'No longer live';
  const age = itemAgeHours(i.sourceDate, i.arrival, i.now);
  return age !== null && age > SLACK.maxAgeHours ? 'Over 72 hours old' : null;
}

export interface SlackSendRow { id: string; kind: string; headline: string | null; status: string; detail: string | null; created_at: string }
export interface SlackView {
  connected: boolean; tail: string | null; enabled: boolean; offReason: string | null;
  /** Where it posts and who connected it, when known. `by` is a person's name; `via` says how it was connected. */
  channel: string | null; team: string | null; by: string | null; via: 'button' | 'link' | 'webhook' | null; at: string | null;
  /** Connect links still waiting to be used. Never the links themselves. */
  links: { id: string; expiresAt: string }[];
  sends: { id: string; at: string; headline: string; test: boolean; ok: boolean; detail: string | null }[];
}

/** What the browser may see: never the address, only its last 4 characters. */
export interface SlackRow {
  webhook_url: string; enabled: boolean; off_reason: string | null;
  channel?: string | null; team_name?: string | null; connected_by_name?: string | null; connected_via?: string | null; connected_at?: string | null;
}
export function slackView(row: SlackRow | null, sends: SlackSendRow[], links: { id: string; expires_at: string }[] = []): SlackView {
  const via = row?.connected_via;
  return {
    connected: !!row,
    tail: row ? row.webhook_url.slice(-4) : null,
    enabled: row?.enabled === true,
    offReason: row?.off_reason ?? null,
    channel: row?.channel ?? null, team: row?.team_name ?? null, by: row?.connected_by_name ?? null,
    via: via === 'button' || via === 'link' || via === 'webhook' ? via : null, at: row?.connected_at ?? null,
    links: links.map((l) => ({ id: l.id, expiresAt: l.expires_at })),
    sends: sends.filter((s) => s.status === 'sent' || s.status === 'failed').slice(0, SLACK.listSize).map((s) => ({
      id: s.id, at: s.created_at, headline: s.kind === 'test' ? 'Test' : s.headline || 'Untitled story',
      test: s.kind === 'test', ok: s.status === 'sent', detail: s.status === 'sent' ? null : s.detail,
    })),
  };
}

/** One plain line per failed Slack post for the daily alert email. */
export function slackAlertLines(rows: { context?: { feed?: string; reason?: string } | null }[]): string[] {
  return rows.filter((r) => r.context?.reason).map((r) => `${r.context!.feed ?? 'A feed'}, Slack: ${r.context!.reason}`);
}
