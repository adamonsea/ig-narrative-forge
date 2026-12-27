/**
 * Posting a feed's new stories to its own Slack channel: pure rules, no I/O except the one post helper.
 * The address is a secret: it never appears in a view, a log line or an error. Re-exported in
 * src/lib/slackRules.ts; checked by src/test/slackSend.test.ts.
 */
import { itemAgeHours } from './autopilotAge.ts';
import { feedIconUrl } from './pushRules.ts';

export const SLACK = {
  timeoutMs: 8000,
  maxAgeHours: 72,
  listSize: 10,
  /** Channels one feed may post to. */
  maxChannels: 5,
  guide: 'https://api.slack.com/messaging/webhooks',
  gone: 'Slack says this address no longer exists',
  full: 'Up to 5 channels per feed.',
  duplicate: 'Already connected',
  /** How long a story waits for its picture before it is sent without one. */
  pictureWaitMs: 180_000,
  waiting: 'Waiting for the picture',
  waitingMenu: 'Sending when the picture is ready',
} as const;
/** How a channel gets its stories: every new one as it is published, or only the ones the owner sends by hand. */
export type SlackMode = 'auto' | 'hand';
export const SLACK_MODES: { value: SlackMode; label: string }[] = [
  { value: 'auto', label: 'Every new story' },
  { value: 'hand', label: 'Only stories I send' },
];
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

/** The feed's own install icon, never Curatr's fallback when the feed has none. */
export const slackFeedIcon = (siteUrl: string, slug: string, ownIcon: string | null | undefined): string | null =>
  ownIcon ? feedIconUrl(siteUrl, slug) : null;

/** One quiet feed identity at the top of every Slack card. */
export function feedContext(feedName: string, icon: string | null): Record<string, unknown> {
  return {
    type: 'context',
    elements: [
      ...(icon ? [{ type: 'image', image_url: icon, alt_text: feedName.slice(0, 1900) }] : []),
      { type: 'plain_text', text: feedName },
    ],
  };
}

export function storyMessage(s: { headline: string; summary: string; image: string | null; source: string | null; feedName: string; url: string; feedIcon?: string | null }): SlackMessage {
  const blocks: Record<string, unknown>[] = [feedContext(s.feedName, s.feedIcon ?? null)];
  if (s.image) blocks.push({ type: 'image', image_url: s.image, alt_text: s.headline.slice(0, 1900) });
  blocks.push({ type: 'section', text: { type: 'mrkdwn', text: `*${esc(s.headline).slice(0, 2900)}*` } });
  if (s.summary) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: esc(s.summary).slice(0, 2900) } });
  if (s.source) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: `From ${esc(s.source)}` }] });
  blocks.push({ type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: `Read on ${s.feedName}`.slice(0, 75) }, url: s.url }] });
  return { text: `${s.feedName}: ${s.headline}`, blocks };
}

export function testMessage(feedName: string, url: string, image: string | null = null, feedIcon: string | null = null): SlackMessage {
  return {
    text: `${feedName}: Test`,
    blocks: [
      feedContext(feedName, feedIcon),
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

/**
 * Why a story is not sent to a channel, or null when it should go. A hand-picked send (`hand`) is the owner's
 * choice: the channel's mode, when it was switched on and the story's age don't apply to it.
 */
export function skipReason(i: {
  enabled: boolean; enabledAt: string | null; queuedAt: string; live: boolean;
  sourceDate?: string | null | undefined; arrival?: string | null | undefined; now: number;
  mode?: SlackMode | undefined; hand?: boolean | undefined;
}): string | null {
  if (!i.enabled) return 'Slack was off';
  if (!i.live) return 'No longer live';
  if (i.hand) return null;
  if (i.mode === 'hand') return 'Channel takes only stories sent by hand';
  if (i.enabledAt && Date.parse(i.queuedAt) < Date.parse(i.enabledAt)) return 'Published before Slack was switched on';
  const age = itemAgeHours(i.sourceDate, i.arrival, i.now);
  return age !== null && age > SLACK.maxAgeHours ? 'Over 72 hours old' : null;
}

/**
 * Whether a story's post waits for its picture: it has none yet, and one is still on its way, either the
 * automatic picture a newly published story gets (`expected`, the publisher's own rule) or a picture job
 * running now. Three minutes from the later of the two, then it goes without.
 */
export function waitForPicture(i: {
  hasPicture: boolean; expected: boolean; publishedAt?: string | null | undefined; jobAt?: string | null | undefined; now: number;
}): boolean {
  if (i.hasPicture) return false;
  const within = (t: string | null | undefined) => {
    const ms = t ? Date.parse(t) : NaN;
    return Number.isFinite(ms) && i.now - ms < SLACK.pictureWaitMs;
  };
  return (i.expected && within(i.publishedAt)) || within(i.jobAt);
}

/** "#channel · Workspace", or the last 4 characters of a pasted address. Never the address. */
export function channelLabel(c: { channel?: string | null | undefined; team_name?: string | null | undefined; webhook_url?: string | undefined }): string {
  const name = c.channel ? `#${c.channel.replace(/^#/, '')}` : c.webhook_url ? `Webhook …${c.webhook_url.slice(-4)}` : 'Slack channel';
  return c.team_name ? `${name} · ${c.team_name}` : name;
}
/** A channel's short name for "Sent to …" lines. */
export const channelName = (channel: string | null | undefined) => (channel ? `#${channel.replace(/^#/, '')}` : 'Slack');

export interface SlackSendRow { id: string; kind: string; headline: string | null; status: string; detail: string | null; created_at: string; slack_id?: string | null }
export interface SlackChannelView {
  id: string; label: string; channel: string | null; team: string | null; tail: string;
  mode: SlackMode; enabled: boolean; offReason: string | null;
  /** `by` is a person's name; `via` says how it was connected. */
  by: string | null; via: 'button' | 'link' | 'webhook' | null; at: string | null;
  /** The last 10 posts to this channel; the first is its last result. */
  sends: { id: string; at: string; headline: string; test: boolean; ok: boolean; detail: string | null; /** Left out: this source item had already gone to the channel. */ skipped?: true }[];
}
export interface SlackView {
  channels: SlackChannelView[];
  /** False once the feed has its 5 channels. */
  canAdd: boolean;
  /** Connect links still waiting to be used. Never the links themselves. */
  links: { id: string; expiresAt: string }[];
}

/** What the browser may see: never the address, only its last 4 characters. */
export interface SlackRow {
  id: string; webhook_url: string; enabled: boolean; off_reason: string | null; mode?: string | null;
  channel?: string | null; team_name?: string | null; connected_by_name?: string | null; connected_via?: string | null; connected_at?: string | null;
}
export function slackView(rows: SlackRow[], sends: SlackSendRow[], links: { id: string; expires_at: string }[] = []): SlackView {
  return {
    channels: rows.map((row) => {
      const via = row.connected_via;
      return {
        id: row.id, label: channelLabel(row), channel: row.channel ?? null, team: row.team_name ?? null, tail: row.webhook_url.slice(-4),
        mode: row.mode === 'hand' ? 'hand' : 'auto', enabled: row.enabled === true, offReason: row.off_reason ?? null,
        by: row.connected_by_name ?? null, via: via === 'button' || via === 'link' || via === 'webhook' ? via : null, at: row.connected_at ?? null,
        sends: sends.filter((s) => s.slack_id === row.id && (s.status === 'sent' || s.status === 'failed' || s.kind === 'skip')).slice(0, SLACK.listSize).map((s) => ({
          id: s.id, at: s.created_at, headline: s.kind === 'test' ? 'Test' : s.headline || 'Untitled story',
          test: s.kind === 'test', ok: s.status === 'sent', detail: s.kind === 'skip' ? 'Already sent' : s.status === 'sent' ? null : s.detail,
          ...(s.kind === 'skip' ? { skipped: true as const } : {}),
        })),
      };
    }),
    canAdd: rows.length < SLACK.maxChannels,
    links: links.map((l) => ({ id: l.id, expiresAt: l.expires_at })),
  };
}

/**
 * "Send a story" on the Desk: a general list of places a published story can be sent by hand.
 * Only Slack channels today; reader alerts and other channels join the same list later.
 */
export interface SendDestination { id: string; kind: 'slack'; label: string }
export interface StorySent { storyId: string; destinationId: string | null; label: string; at: string }
export interface SendBoard {
  destinations: SendDestination[]; sent: StorySent[];
  /** Hand-picked or automatic sends still waiting, e.g. for the story's picture. */
  waiting?: { storyId: string; destinationId: string }[] | undefined;
}
export const alreadySent = (at: string, fmt: (iso: string) => string) => `Already sent ${fmt(at)}`;

/** One plain line per failed Slack post for the daily alert email. */
export function slackAlertLines(rows: { context?: { feed?: string; reason?: string; channel?: string | null } | null }[]): string[] {
  return rows.filter((r) => r.context?.reason).map((r) => `${r.context!.feed ?? 'A feed'}, Slack${r.context!.channel ? ` #${r.context!.channel}` : ''}: ${r.context!.reason}`);
}
