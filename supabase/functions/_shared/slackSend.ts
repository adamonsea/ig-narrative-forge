/**
 * The one sender for "Post new stories to Slack". A feed has up to 5 channels. Stories are queued by the database
 * trigger `queue_story_for_slack` the first time they become published, once per channel and source item for every
 * switched-on channel in "Every new story" mode; this drains the queue, run by the /api/public/slack-send job route.
 * The owner's hand-picked "Send" (`sendStoryNow`) takes the same one slot per channel and story, so no route ever
 * sends a story to a channel twice. Rules: slackRules.ts. Storage is passed in.
 */
import { KNOWN_PUBLICATIONS } from './publisherNames.ts';
import { feedAllowsAutoPictures, needsPublishIllustration } from './illustration-gate.ts';
import { ensureShareCopy, sharePictureUrl } from './sharePicture.ts';
import {
  SLACK, SLACK_FAILED_MESSAGE, ownPicture, postToSlack, skipReason, slackFeedIcon, storyMessage, storyText, testMessage, waitForPicture,
  type SlackMode, type SlackResult, type SlideText,
} from './slackRules.ts';

export interface QueuedSend {
  id: string; topic_id: string; topic_article_id: string | null; story_id: string | null; created_at: string;
  /** The channel this send is for, and whether the owner picked it by hand. */
  slack_id?: string | null; route?: 'auto' | 'hand' | null;
}
/** One Slack channel of one feed. */
export interface SlackFeed {
  id: string; topic_id: string; name: string; slug: string; webhook_url: string; enabled: boolean; enabled_at: string | null;
  mode: SlackMode; channel: string | null;
  /** The feed's own install artwork; empty means no icon, never Curatr's fallback. */
  icon: string | null;
}
export interface SlackStory {
  id: string; title: string | null; live: boolean; slides: SlideText[];
  cover: string | null; generatedAt: string | null; source: string | null;
  /** The picture's JPG copy (Slack shows no WebP), made by the store the first time it's needed. */
  share?: string | null | undefined;
  sourceDate: string | null; arrival: string | null;
  /** Set when the story has no picture: whether the publisher's rules give it one, when it went live, and a picture job running now. */
  picture?: { expected: boolean; publishedAt: string | null; jobAt: string | null } | undefined;
}
export interface SlackStore {
  /** Take every waiting story send, each by one caller only. */
  claim(): Promise<QueuedSend[]>;
  /** One channel, only if it belongs to that feed. */
  dest(slackId: string, topicId: string): Promise<SlackFeed | null>;
  story(send: QueuedSend): Promise<SlackStory | null>;
  finish(id: string, status: 'sent' | 'failed' | 'skipped', detail: string): Promise<void>;
  /** Back to waiting, for its picture; the queue looks again each minute and when the picture is saved. */
  hold?(id: string): Promise<void>;
  switchOff(slackId: string, reason: string): Promise<void>;
  logFailure(topicId: string, feedName: string, reason: string, channel?: string | null): Promise<void>;
  /** A recent picture of the feed's own, as a JPG, for the test card. */
  testPicture?(topicId: string): Promise<string | null>;
  /**
   * A hand-picked send: takes the one slot a story has per channel. `already` when it has gone there
   * (or is going now), by any route; null when the story isn't one of this feed's.
   */
  claimHand?(dest: SlackFeed, storyId: string): Promise<{ send: QueuedSend } | { already: string | null; waiting?: boolean } | null>;
}
export interface SendDeps {
  siteUrl: string; supabaseUrl: string;
  fetch?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
  now?: (() => number) | undefined;
  timeoutMs?: number | undefined;
}

type Outcome = { status: 'sent' | 'failed' | 'skipped' | 'held'; detail: string };
/** One story to one channel. Its own retry, failure record and switch-off: nothing here touches another channel. */
async function deliverOne(store: SlackStore, send: QueuedSend, deps: SendDeps): Promise<Outcome> {
  const done = async (status: 'sent' | 'failed' | 'skipped', detail: string): Promise<Outcome> => { await store.finish(send.id, status, detail); return { status, detail }; };
  try {
    const feed = send.slack_id ? await store.dest(send.slack_id, send.topic_id) : null;
    const story = feed ? await store.story(send) : null;
    const skip = !feed ? 'Slack was removed' : skipReason({
      enabled: feed.enabled, enabledAt: feed.enabled_at, queuedAt: send.created_at, live: story?.live === true,
      sourceDate: story?.sourceDate, arrival: story?.arrival, now: (deps.now ?? Date.now)(), mode: feed.mode, hand: send.route === 'hand',
    });
    if (skip || !feed || !story) return await done('skipped', skip ?? 'No longer live');
    // A picture still on its way: the send waits in the queue, up to three minutes, and nothing is posted yet.
    const p = story.picture;
    if (p && store.hold && waitForPicture({
      hasPicture: Boolean(story.cover), expected: p.expected, jobAt: p.jobAt, now: (deps.now ?? Date.now)(),
      publishedAt: p.publishedAt ?? (send.route === 'hand' ? null : send.created_at),
    })) { await store.hold(send.id); return { status: 'held', detail: SLACK.waiting }; }
    const { headline, summary } = storyText(story.slides, story.title);
    const r = await postToSlack(feed.webhook_url, storyMessage({
      headline, summary, source: story.source,
      image: ownPicture(story.cover, story.generatedAt, deps.supabaseUrl) ? sharePictureUrl(story.cover, story.share) : null,
      feedName: feed.name, feedIcon: slackFeedIcon(deps.siteUrl, feed.slug, feed.icon), url: `${deps.siteUrl}/@${feed.slug}/story/${story.id}`,
    }), deps.fetch, deps.timeoutMs);
    const out = await done(r.ok ? 'sent' : 'failed', r.detail);
    if (!r.ok) {
      if (r.gone) await store.switchOff(feed.id, r.detail);
      await store.logFailure(send.topic_id, feed.name, r.detail, feed.channel);
    }
    return out;
  } catch {
    await store.finish(send.id, 'failed', 'Could not send').catch(() => undefined);
    return { status: 'failed', detail: 'Could not send' };
  }
}

export async function deliverQueued(store: SlackStore, deps: SendDeps): Promise<{ sent: number; failed: number; skipped: number; held?: number }> {
  const out: { sent: number; failed: number; skipped: number; held?: number } = { sent: 0, failed: 0, skipped: 0 };
  for (const send of await store.claim()) {
    const { status } = await deliverOne(store, send, deps);
    if (status === 'held') out.held = (out.held ?? 0) + 1; else out[status]++;
  }
  return out;
}

export type HandResult = { ok: true; at: string; /** Held until the story's picture is ready. */ waiting?: true } | { ok: false; already?: string | null; detail: string };
/**
 * The owner sends one published story to one channel now, whatever the channel's mode or the story's age.
 * Never twice to the same channel: a story that has already gone there, by any route, is refused.
 * A story whose picture is still on its way is held in the queue and sent when it is ready.
 */
export async function sendStoryNow(store: SlackStore, o: { topicId: string; slackId: string; storyId: string }, deps: SendDeps): Promise<HandResult> {
  const dest = await store.dest(o.slackId, o.topicId);
  if (!dest || !store.claimHand) return { ok: false, detail: 'That channel is no longer connected.' };
  if (!dest.enabled) return { ok: false, detail: 'That channel is switched off.' };
  const c = await store.claimHand(dest, o.storyId);
  if (!c) return { ok: false, detail: 'That story is no longer live.' };
  const at = new Date((deps.now ?? Date.now)()).toISOString();
  if ('already' in c) return c.waiting ? { ok: true, at, waiting: true } : { ok: false, already: c.already, detail: c.already ? 'Already sent' : 'Being sent now' };
  const r = await deliverOne(store, c.send, deps);
  if (r.status === 'held') return { ok: true, at, waiting: true };
  return r.status === 'sent' ? { ok: true, at }
    : { ok: false, detail: r.status === 'skipped' ? 'That story is no longer live.' : r.detail };
}

/** One test card to one channel of a feed; an address Slack says is gone switches that channel off. */
export async function sendTest(store: SlackStore, slackId: string, topicId: string, deps: SendDeps): Promise<SlackResult | null> {
  const feed = await store.dest(slackId, topicId);
  if (!feed) return null;
  const picture = await store.testPicture?.(topicId).catch(() => null) ?? null;
  const r = await postToSlack(feed.webhook_url, testMessage(feed.name, `${deps.siteUrl}/@${feed.slug}`, picture, slackFeedIcon(deps.siteUrl, feed.slug, feed.icon)), deps.fetch, deps.timeoutMs);
  if (r.gone) await store.switchOff(feed.id, r.detail);
  return r;
}

/** The live store. `db` is a service-role client; the tables are closed to every other role. */
export function supabaseSlackStore(db: any, supabaseUrl = ''): SlackStore {
  const SEND_COLS = 'id, topic_id, topic_article_id, story_id, created_at, slack_id, route';
  const SHARE_COLS = 'cover_share_url, cover_share_width, cover_share_height, cover_share_bytes';
  const jpg = async (s: any): Promise<string | null> => ownPicture(s.cover_illustration_url, s.illustration_generated_at, supabaseUrl)
    ? ((await ensureShareCopy(db, supabaseUrl, s).catch(() => null))?.cover_share_url ?? null) : null;
  const readStory = async (send: QueuedSend) => {
    const cols = 'id, title, status, is_published, published_at, skip_auto_illustration, illustration_claimed_at, publication_name, cover_illustration_url, ' + SHARE_COLS + ', illustration_generated_at, topic_articles!inner(topic_id, created_at, source_id, shared_article_content(published_at, source_domain)), slides(slide_number, content)';
    const base = () => db.from('stories').select(cols).eq('topic_articles.topic_id', send.topic_id);
    let { data } = send.story_id ? await base().eq('id', send.story_id).maybeSingle() : { data: null };
    if (!data && send.topic_article_id) ({ data } = await base().eq('topic_article_id', send.topic_article_id).eq('is_published', true).limit(1).maybeSingle());
    return data;
  };
  return {
    async claim() {
      const { data } = await db.from('feed_slack_sends').update({ status: 'sending' }).eq('status', 'queued').eq('kind', 'story')
        .select(SEND_COLS);
      return (data ?? []) as QueuedSend[];
    },
    async dest(slackId, topicId) {
      const [{ data: row }, { data: topic }] = await Promise.all([
        db.from('feed_slack').select('id, topic_id, webhook_url, enabled, enabled_at, mode, channel').eq('id', slackId).eq('topic_id', topicId).maybeSingle(),
        db.from('topics').select('name, slug, branding_config').eq('id', topicId).maybeSingle(),
      ]);
      const brand = topic?.branding_config;
      const icon = brand?.icon_variants?.['pwa-192'] || brand?.icon_variants?.['pwa-512'] || brand?.icon_url || null;
      return row && topic ? { ...row, mode: row.mode === 'hand' ? 'hand' : 'auto', name: topic.name, slug: topic.slug, icon } : null;
    },
    async claimHand(dest, storyId) {
      const { data: st } = await db.from('stories').select('id, title, topic_article_id, topic_articles!inner(topic_id)')
        .eq('id', storyId).eq('topic_articles.topic_id', dest.topic_id).eq('is_published', true).eq('status', 'published').maybeSingle();
      if (!st?.topic_article_id) return null;
      const { data: made } = await db.from('feed_slack_sends').insert({
        topic_id: dest.topic_id, slack_id: dest.id, channel: dest.channel, route: 'hand', topic_article_id: st.topic_article_id,
        story_id: st.id, kind: 'story', headline: st.title, status: 'sending',
      }).select(SEND_COLS).maybeSingle();
      if (made) return { send: made as QueuedSend };
      // The slot is taken: gone or going already, unless that earlier try failed or was skipped.
      const { data: was } = await db.from('feed_slack_sends').select('id, status, finished_at, created_at')
        .eq('slack_id', dest.id).eq('topic_article_id', st.topic_article_id).eq('kind', 'story').maybeSingle();
      if (!was) return null;
      if (was.status === 'failed' || was.status === 'skipped') {
        const { data: again } = await db.from('feed_slack_sends').update({ status: 'sending', route: 'hand', story_id: st.id, headline: st.title, detail: null, finished_at: null })
          .eq('id', was.id).in('status', ['failed', 'skipped']).select(SEND_COLS).maybeSingle();
        if (again) return { send: again as QueuedSend };
      }
      return { already: was.status === 'sent' ? (was.finished_at ?? was.created_at) : null, ...(was.status === 'queued' ? { waiting: true } : {}) };
    },
    async story(send) {
      let s = await readStory(send);
      // A story saved a moment before its text: look once more.
      if (s && !(s.slides ?? []).length) { await new Promise((r) => setTimeout(r, 4000)); s = (await readStory(send)) ?? s; }
      if (!s) return null;
      const ta = s.topic_articles ?? {};
      const domain = String(ta.shared_article_content?.source_domain ?? '').replace(/^www\./, '');
      let source: string | null = s.publication_name?.trim() || null;
      if (!source && ta.source_id) {
        const { data: src } = await db.from('content_sources').select('source_name').eq('id', ta.source_id).maybeSingle();
        source = src?.source_name?.trim() || null;
      }
      // No picture yet: is one still coming? The same rules the publisher uses to give a live story its picture.
      let picture: SlackStory['picture'];
      if (!s.cover_illustration_url) {
        let expected = needsPublishIllustration(s);
        if (expected) {
          const { data: auto } = await db.from('topic_automation_settings').select('automation_mode, auto_illustrate_in_holiday').eq('topic_id', send.topic_id).maybeSingle();
          expected = feedAllowsAutoPictures(auto);
        }
        picture = { expected, publishedAt: s.published_at ?? null, jobAt: s.illustration_claimed_at ?? null };
      }
      return {
        picture,
        id: s.id, title: s.title, live: s.is_published === true && s.status === 'published', slides: s.slides ?? [],
        cover: s.cover_illustration_url, generatedAt: s.illustration_generated_at, share: await jpg(s),
        source: source || KNOWN_PUBLICATIONS[domain] || domain || null,
        sourceDate: ta.shared_article_content?.published_at ?? null, arrival: ta.created_at ?? null,
      };
    },
    async finish(id, status, detail) {
      await db.from('feed_slack_sends').update({ status, detail, finished_at: new Date().toISOString() }).eq('id', id);
    },
    async hold(id) {
      await db.rpc('hold_slack_send', { p_id: id });
    },
    async switchOff(slackId, reason) {
      await db.from('feed_slack').update({ enabled: false, off_reason: reason }).eq('id', slackId);
    },
    async testPicture(topicId) {
      const { data } = await db.from('stories')
        .select('id, cover_illustration_url, illustration_generated_at, ' + SHARE_COLS + ', topic_articles!inner(topic_id)')
        .eq('topic_articles.topic_id', topicId).eq('is_published', true).eq('status', 'published')
        .not('illustration_generated_at', 'is', null).not('cover_illustration_url', 'is', null)
        .order('published_at', { ascending: false, nullsFirst: false }).limit(5);
      for (const s of data ?? []) {
        const url = sharePictureUrl(s.cover_illustration_url, await jpg(s));
        if (url && ownPicture(s.cover_illustration_url, s.illustration_generated_at, supabaseUrl)) return url;
      }
      return null;
    },
    async logFailure(topicId, feedName, reason, channel) {
      await db.from('system_logs').insert({ level: 'error', message: SLACK_FAILED_MESSAGE, function_name: 'slack-send', context: { topic_id: topicId, feed: feedName, reason, ...(channel ? { channel } : {}) } });
    },
  };
}
export { SLACK };
