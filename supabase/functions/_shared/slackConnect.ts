/**
 * Connecting a feed to a Slack channel with Slack's own "Add to Slack" screen, so the person choosing the
 * channel never handles an address. Two one-time values, both kept only as a hash:
 *  - state: one Add to Slack round trip, tied to one feed and the person who started it, 10 minutes, single use;
 *  - link: a connect link a feed manager sends to someone with Slack rights, one feed, 7 days, single use, cancellable.
 * Only the way the posting address arrives lives here; sending stays in slackSend.ts. Storage and fetch are passed in.
 * The client secret is used in one place (the code exchange) and never returned, logged or stored.
 */
import { SLACK, feedContext, isSlackWebhook, postToSlack, slackFeedIcon, type SlackMessage } from './slackRules.ts';

export const SLACK_APP = {
  clientId: '12814005094659.13044102137584',
  scope: 'incoming-webhook',
  authorizeUrl: 'https://slack.com/oauth/v2/authorize',
  accessUrl: 'https://slack.com/api/oauth.v2.access',
  /** Registered in the Slack app; only these two are ever sent. */
  liveRedirect: 'https://curatr.pro/api/slack/oauth/callback',
  previewRedirect: 'https://id-preview--65bbd18a-918e-4c43-a124-21fdf7b60408.lovable.app/api/slack/oauth/callback',
  stateMinutes: 10,
  linkDays: 7,
} as const;

export const CONNECT_TEXT = {
  cancelled: "Slack wasn't connected. Nothing was saved.",
  failed: "Slack didn't finish connecting. Nothing was saved. Try again.",
  expired: 'That took too long or was already used. Start again.',
  notSetUp: "Add to Slack isn't switched on yet.",
  invalidLink: 'This link is no longer valid',
} as const;

const previewHost = new URL(SLACK_APP.previewRedirect).host;
/** The registered return address for the site the person is on: the preview's own, otherwise the live site's. */
export const redirectUriFor = (host: string | null | undefined) =>
  (host ?? '').toLowerCase().split(':')[0] === previewHost ? SLACK_APP.previewRedirect : SLACK_APP.liveRedirect;
/** Where a connect link opens: the same site it was made on. */
export const siteFor = (host: string | null | undefined) => new URL(redirectUriFor(host)).origin;

export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function hashToken(token: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export interface ConnectRow {
  id: string; topic_id: string; kind: 'state' | 'link'; token_hash: string; link_id: string | null;
  created_by: string | null; redirect_uri: string | null; expires_at: string; used_at: string | null; cancelled_at: string | null;
  /** "Change channel": the one channel this round trip replaces. Empty when it adds a channel. */
  slack_id?: string | null;
}
/** What saving a channel came to. `full` at 5 channels; `duplicate` when that channel is already on the feed. */
export type SaveResult = 'saved' | 'duplicate' | 'full' | 'failed';
export interface Connection {
  webhook_url: string; channel: string | null; channel_id: string | null; team_name: string | null;
  connected_by: string | null; connected_by_name: string | null; connected_via: 'button' | 'link' | 'webhook'; connected_at: string;
}
export interface ConnectStore {
  insert(row: Omit<ConnectRow, 'id' | 'used_at' | 'cancelled_at'>): Promise<ConnectRow | null>;
  byHash(hash: string): Promise<ConnectRow | null>;
  byId(id: string): Promise<ConnectRow | null>;
  /** Marks it used only if it is unused, not cancelled and not expired; true for the one caller that got it. */
  use(id: string, nowIso: string): Promise<boolean>;
  cancel(id: string, topicId: string, nowIso: string): Promise<boolean>;
  openLinks(topicId: string, nowIso: string): Promise<{ id: string; expires_at: string }[]>;
  feed(topicId: string): Promise<{ name: string; slug: string; icon: string | null; installIcon?: string | null } | null>;
  /** Adds a channel to the feed, or replaces the one named (that row only). */
  save(topicId: string, c: Connection, replaceId?: string | null): Promise<SaveResult>;
  /** Makes a connect link usable again after a save that added nothing. */
  reopen?(id: string): Promise<void>;
  personName(userId: string): Promise<string | null>;
}

const live = (r: ConnectRow | null, kind: ConnectRow['kind'], now: number): r is ConnectRow =>
  !!r && r.kind === kind && !r.used_at && !r.cancelled_at && Date.parse(r.expires_at) > now;

const authorizeUrl = (state: string, redirectUri: string) =>
  `${SLACK_APP.authorizeUrl}?${new URLSearchParams({ client_id: SLACK_APP.clientId, scope: SLACK_APP.scope, redirect_uri: redirectUri, state })}`;

async function newState(store: ConnectStore, o: { topicId: string; userId: string | null; linkId: string | null; host: string | null | undefined; now: number; channelId?: string | null | undefined }): Promise<string | null> {
  const state = newToken();
  const redirect = redirectUriFor(o.host);
  const row = await store.insert({
    topic_id: o.topicId, kind: 'state', token_hash: await hashToken(state), link_id: o.linkId, created_by: o.userId,
    redirect_uri: redirect, expires_at: new Date(o.now + SLACK_APP.stateMinutes * 60_000).toISOString(),
    ...(o.channelId ? { slack_id: o.channelId } : {}),
  });
  return row ? authorizeUrl(state, redirect) : null;
}

/** A feed manager pressed Add to Slack, or Change channel on one row (`channelId`). The caller has already been checked against the feed. */
export const startConnect = (store: ConnectStore, o: { topicId: string; userId: string; host: string | null | undefined; now: number; channelId?: string | null | undefined }) =>
  newState(store, { ...o, linkId: null });

/** A connect link for one feed. The address is returned once and never stored. */
export async function makeLink(store: ConnectStore, o: { topicId: string; userId: string; host: string | null | undefined; now: number }): Promise<{ url: string; expiresAt: string } | null> {
  const token = newToken();
  const expiresAt = new Date(o.now + SLACK_APP.linkDays * 86_400_000).toISOString();
  const row = await store.insert({ topic_id: o.topicId, kind: 'link', token_hash: await hashToken(token), link_id: null, created_by: o.userId, redirect_uri: null, expires_at: expiresAt });
  return row ? { url: `${siteFor(o.host)}/connect/slack/${token}`, expiresAt } : null;
}

/** What the public connect page may show: the feed's name and icon, nothing else. Null for a link that is no longer valid. */
export async function linkInfo(store: ConnectStore, token: string, now: number): Promise<{ feedName: string; icon: string | null } | null> {
  const row = token ? await store.byHash(await hashToken(token)) : null;
  if (!live(row, 'link', now)) return null;
  const feed = await store.feed(row.topic_id);
  return feed ? { feedName: feed.name, icon: feed.icon } : null;
}

/** Add to Slack pressed on the public connect page. */
export async function startFromLink(store: ConnectStore, token: string, host: string | null | undefined, now: number): Promise<string | null> {
  const row = token ? await store.byHash(await hashToken(token)) : null;
  if (!live(row, 'link', now)) return null;
  return newState(store, { topicId: row.topic_id, userId: null, linkId: row.id, host, now });
}

export function connectedMessage(feedName: string, url: string, feedIcon: string | null = null): SlackMessage {
  return {
    text: `${feedName}: Curatr is connected to this channel`,
    blocks: [
      feedContext(feedName, feedIcon),
      { type: 'section', text: { type: 'mrkdwn', text: '*Curatr is connected to this channel*' } },
      { type: 'section', text: { type: 'mrkdwn', text: `New stories from ${feedName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')} will appear here as they are published.` } },
      { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: `Read on ${feedName}`.slice(0, 75) }, url }] },
    ],
  };
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export interface FinishResult {
  result: 'connected' | 'cancelled' | 'failed';
  /** Where to send the person back to: the feed's Share settings (a manager), the connect page (a link), or nowhere known. */
  back: { kind: 'settings'; slug: string } | { kind: 'link' } | { kind: 'unknown' };
  message: string;
  channel?: string; team?: string;
}

/** Slack sent the person back. Nothing is saved unless the state is ours, unused and in time, and Slack hands over a posting address. */
export async function finishConnect(store: ConnectStore, o: {
  state: string | null; code: string | null; error: string | null; clientSecret: string | undefined;
  siteUrl: string; now: number; fetch?: Fetch | undefined; timeoutMs?: number | undefined;
}): Promise<FinishResult> {
  const nowIso = new Date(o.now).toISOString();
  const row = o.state ? await store.byHash(await hashToken(o.state)) : null;
  // Single use: only the caller that marks it used carries on.
  if (!live(row, 'state', o.now) || !(await store.use(row.id, nowIso))) return { result: 'failed', back: { kind: 'unknown' }, message: CONNECT_TEXT.expired };
  const feed = await store.feed(row.topic_id);
  const back: FinishResult['back'] = row.link_id ? { kind: 'link' } : feed ? { kind: 'settings', slug: feed.slug } : { kind: 'unknown' };
  const fail = (message: string = CONNECT_TEXT.failed): FinishResult => ({ result: 'failed', back, message });
  if (o.error || !o.code) return o.error === 'access_denied' ? { result: 'cancelled', back, message: CONNECT_TEXT.cancelled } : fail();
  if (!feed) return fail();
  if (!o.clientSecret) return fail(CONNECT_TEXT.notSetUp);
  const link = row.link_id ? await store.byId(row.link_id) : null;
  if (row.link_id && (!live(link, 'link', o.now) || link.topic_id !== row.topic_id)) return fail(CONNECT_TEXT.invalidLink);

  let hook: { url?: unknown; channel?: unknown; channel_id?: unknown } | undefined, team: string | null = null;
  try {
    const res = await (o.fetch ?? fetch)(SLACK_APP.accessUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: SLACK_APP.clientId, client_secret: o.clientSecret, code: o.code, redirect_uri: row.redirect_uri ?? SLACK_APP.liveRedirect }).toString(),
      signal: AbortSignal.timeout(o.timeoutMs ?? 8000),
    });
    const body = await res.json().catch(() => null) as { ok?: boolean; incoming_webhook?: typeof hook; team?: { name?: unknown } } | null;
    if (!res.ok || body?.ok !== true) return fail();
    hook = body.incoming_webhook;
    team = typeof body.team?.name === 'string' ? body.team.name.slice(0, 200) : null;
  } catch { return fail(); }
  if (!hook || !isSlackWebhook(hook.url)) return fail();
  // A connect link is spent only now, so a cancelled or failed try leaves it usable.
  if (link && !(await store.use(link.id, nowIso))) return fail(CONNECT_TEXT.invalidLink);

  const channel = typeof hook.channel === 'string' ? hook.channel.replace(/^#/, '').slice(0, 200) : null;
  const saved = await store.save(row.topic_id, {
    webhook_url: hook.url, channel, channel_id: typeof hook.channel_id === 'string' ? hook.channel_id.slice(0, 50) : null, team_name: team,
    connected_by: row.created_by, connected_by_name: row.created_by ? await store.personName(row.created_by).catch(() => null) : null,
    connected_via: link ? 'link' : 'button', connected_at: nowIso,
  }, row.slack_id ?? null);
  if (saved !== 'saved') {
    if (link) await store.reopen?.(link.id).catch(() => undefined);
    return fail(saved === 'duplicate' ? SLACK.duplicate : saved === 'full' ? SLACK.full : CONNECT_TEXT.failed);
  }
  await postToSlack(hook.url, connectedMessage(feed.name, `${o.siteUrl}/@${feed.slug}`, slackFeedIcon(o.siteUrl, feed.slug, feed.installIcon)), o.fetch, o.timeoutMs).catch(() => null);
  return { result: 'connected', back, message: connectedLine(channel, team), ...(channel ? { channel } : {}), ...(team ? { team } : {}) };
}

/** "Connected to #channel in Workspace", with whatever of the two is known. */
export function connectedLine(channel: string | null | undefined, team: string | null | undefined): string {
  return `Connected${channel ? ` to #${channel.replace(/^#/, '')}` : ''}${team ? ` in ${team}` : ''}`;
}

/**
 * One channel into a feed's list. Adding stops at 5 and refuses a channel the feed already has. Replacing touches
 * that row only and keeps its mode; a different channel gets a new id, so "sent there already" never carries over.
 */
export async function saveChannel(db: any, topicId: string, c: Connection, replaceId?: string | null): Promise<SaveResult> {
  const { data } = await db.from('feed_slack').select('id, webhook_url, channel_id, team_name').eq('topic_id', topicId);
  const rows = (data ?? []) as { id: string; webhook_url: string; channel_id: string | null; team_name: string | null }[];
  const same = (r: (typeof rows)[number]) => r.webhook_url === c.webhook_url || (!!c.channel_id && r.channel_id === c.channel_id && (r.team_name ?? '') === (c.team_name ?? ''));
  const old = replaceId ? rows.find((r) => r.id === replaceId) : undefined;
  if (rows.some((r) => r.id !== old?.id && same(r))) return 'duplicate';
  const fields = { ...c, enabled: true, enabled_at: c.connected_at, off_reason: null };
  if (old) {
    const { error } = await db.from('feed_slack').update(same(old) ? fields : { ...fields, id: crypto.randomUUID() }).eq('id', old.id).eq('topic_id', topicId);
    return error ? 'failed' : 'saved';
  }
  if (rows.length >= SLACK.maxChannels) return 'full';
  const { error } = await db.from('feed_slack').insert({ topic_id: topicId, ...fields });
  return !error ? 'saved' : /slack_channel_limit/.test(error.message ?? '') ? 'full' : error.code === '23505' ? 'duplicate' : 'failed';
}

/** The live store. `db` is a service-role client; both tables are closed to every other role. */
export function supabaseConnectStore(db: any): ConnectStore {
  const T = 'feed_slack_connects';
  return {
    async insert(row) { const { data } = await db.from(T).insert(row).select('*').maybeSingle(); return data ?? null; },
    async byHash(hash) { const { data } = await db.from(T).select('*').eq('token_hash', hash).maybeSingle(); return data ?? null; },
    async byId(id) { const { data } = await db.from(T).select('*').eq('id', id).maybeSingle(); return data ?? null; },
    async use(id, nowIso) {
      const { data } = await db.from(T).update({ used_at: nowIso }).eq('id', id).is('used_at', null).is('cancelled_at', null).gt('expires_at', nowIso).select('id');
      return (data ?? []).length === 1;
    },
    async cancel(id, topicId, nowIso) {
      const { data } = await db.from(T).update({ cancelled_at: nowIso }).eq('id', id).eq('topic_id', topicId).eq('kind', 'link').is('used_at', null).is('cancelled_at', null).select('id');
      return (data ?? []).length === 1;
    },
    async openLinks(topicId, nowIso) {
      const { data } = await db.from(T).select('id, expires_at').eq('topic_id', topicId).eq('kind', 'link').is('used_at', null).is('cancelled_at', null)
        .gt('expires_at', nowIso).order('created_at', { ascending: false }).limit(20);
      return data ?? [];
    },
    async feed(topicId) {
      const { data } = await db.from('topics').select('name, slug, branding_config').eq('id', topicId).maybeSingle();
      const brand = data?.branding_config;
      return data ? {
        name: data.name, slug: data.slug, icon: brand?.icon_url || brand?.logo_url || null,
        installIcon: brand?.icon_variants?.['pwa-192'] || brand?.icon_variants?.['pwa-512'] || brand?.icon_url || null,
      } : null;
    },
    async save(topicId, c, replaceId) { return saveChannel(db, topicId, c, replaceId); },
    async reopen(id) { await db.from(T).update({ used_at: null }).eq('id', id).eq('kind', 'link'); },
    async personName(userId) {
      const { data } = await db.auth.admin.getUserById(userId);
      const u = data?.user;
      return (u?.user_metadata?.full_name || u?.user_metadata?.name || u?.email || null) as string | null;
    },
  };
}
