/**
 * The one sender for "Post new stories to Slack". Stories are queued by the database trigger
 * `queue_story_for_slack` the first time they become published (once per feed and source item,
 * so a republish never repeats); this drains the queue, run by the /api/public/slack-send job route. Rules: slackRules.ts. Storage is passed in.
 */
import { KNOWN_PUBLICATIONS } from './publisherNames.ts';
import { ensureShareCopy, sharePictureUrl } from './sharePicture.ts';
import {
  SLACK, SLACK_FAILED_MESSAGE, ownPicture, postToSlack, skipReason, storyMessage, storyText, testMessage,
  type SlackResult, type SlideText,
} from './slackRules.ts';

export interface QueuedSend { id: string; topic_id: string; topic_article_id: string | null; story_id: string | null; created_at: string }
export interface SlackFeed { name: string; slug: string; webhook_url: string; enabled: boolean; enabled_at: string | null }
export interface SlackStory {
  id: string; title: string | null; live: boolean; slides: SlideText[];
  cover: string | null; generatedAt: string | null; source: string | null;
  /** The picture's JPG copy (Slack shows no WebP), made by the store the first time it's needed. */
  share?: string | null | undefined;
  sourceDate: string | null; arrival: string | null;
}
export interface SlackStore {
  /** Take every waiting story send, each by one caller only. */
  claim(): Promise<QueuedSend[]>;
  feed(topicId: string): Promise<SlackFeed | null>;
  story(send: QueuedSend): Promise<SlackStory | null>;
  finish(id: string, status: 'sent' | 'failed' | 'skipped', detail: string): Promise<void>;
  switchOff(topicId: string, reason: string): Promise<void>;
  logFailure(topicId: string, feedName: string, reason: string): Promise<void>;
  /** A recent picture of the feed's own, as a JPG, for the test card. */
  testPicture?(topicId: string): Promise<string | null>;
}
export interface SendDeps {
  siteUrl: string; supabaseUrl: string;
  fetch?: ((url: string, init: RequestInit) => Promise<Response>) | undefined;
  now?: (() => number) | undefined;
  timeoutMs?: number | undefined;
}

export async function deliverQueued(store: SlackStore, deps: SendDeps): Promise<{ sent: number; failed: number; skipped: number }> {
  const out = { sent: 0, failed: 0, skipped: 0 };
  for (const send of await store.claim()) {
    try {
      const feed = await store.feed(send.topic_id);
      const story = feed ? await store.story(send) : null;
      const skip = !feed ? 'Slack was removed' : skipReason({
        enabled: feed.enabled, enabledAt: feed.enabled_at, queuedAt: send.created_at, live: story?.live === true,
        sourceDate: story?.sourceDate, arrival: story?.arrival, now: (deps.now ?? Date.now)(),
      });
      if (skip || !feed || !story) { await store.finish(send.id, 'skipped', skip ?? 'No longer live'); out.skipped++; continue; }
      const { headline, summary } = storyText(story.slides, story.title);
      const r = await postToSlack(feed.webhook_url, storyMessage({
        headline, summary, source: story.source,
        image: ownPicture(story.cover, story.generatedAt, deps.supabaseUrl) ? sharePictureUrl(story.cover, story.share) : null,
        feedName: feed.name, url: `${deps.siteUrl}/@${feed.slug}/story/${story.id}`,
      }), deps.fetch, deps.timeoutMs);
      await store.finish(send.id, r.ok ? 'sent' : 'failed', r.detail);
      if (r.ok) { out.sent++; continue; }
      out.failed++;
      if (r.gone) await store.switchOff(send.topic_id, r.detail);
      await store.logFailure(send.topic_id, feed.name, r.detail);
    } catch {
      await store.finish(send.id, 'failed', 'Could not send').catch(() => undefined);
      out.failed++;
    }
  }
  return out;
}

/** One test card to a feed's own channel; an address Slack says is gone switches the feed's Slack off. */
export async function sendTest(store: SlackStore, topicId: string, deps: SendDeps): Promise<SlackResult | null> {
  const feed = await store.feed(topicId);
  if (!feed) return null;
  const picture = await store.testPicture?.(topicId).catch(() => null) ?? null;
  const r = await postToSlack(feed.webhook_url, testMessage(feed.name, `${deps.siteUrl}/@${feed.slug}`, picture), deps.fetch, deps.timeoutMs);
  if (r.gone) await store.switchOff(topicId, r.detail);
  return r;
}

/** The live store. `db` is a service-role client; the tables are closed to every other role. */
export function supabaseSlackStore(db: any, supabaseUrl = ''): SlackStore {
  const SHARE_COLS = 'cover_share_url, cover_share_width, cover_share_height, cover_share_bytes';
  const jpg = async (s: any): Promise<string | null> => ownPicture(s.cover_illustration_url, s.illustration_generated_at, supabaseUrl)
    ? ((await ensureShareCopy(db, supabaseUrl, s).catch(() => null))?.cover_share_url ?? null) : null;
  const readStory = async (send: QueuedSend) => {
    const cols = 'id, title, status, is_published, publication_name, cover_illustration_url, ' + SHARE_COLS + ', illustration_generated_at, topic_articles!inner(topic_id, created_at, source_id, shared_article_content(published_at, source_domain)), slides(slide_number, content)';
    const base = () => db.from('stories').select(cols).eq('topic_articles.topic_id', send.topic_id);
    let { data } = send.story_id ? await base().eq('id', send.story_id).maybeSingle() : { data: null };
    if (!data && send.topic_article_id) ({ data } = await base().eq('topic_article_id', send.topic_article_id).eq('is_published', true).limit(1).maybeSingle());
    return data;
  };
  return {
    async claim() {
      const { data } = await db.from('feed_slack_sends').update({ status: 'sending' }).eq('status', 'queued').eq('kind', 'story')
        .select('id, topic_id, topic_article_id, story_id, created_at');
      return (data ?? []) as QueuedSend[];
    },
    async feed(topicId) {
      const [{ data: row }, { data: topic }] = await Promise.all([
        db.from('feed_slack').select('webhook_url, enabled, enabled_at').eq('topic_id', topicId).maybeSingle(),
        db.from('topics').select('name, slug').eq('id', topicId).maybeSingle(),
      ]);
      return row && topic ? { ...row, name: topic.name, slug: topic.slug } : null;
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
      return {
        id: s.id, title: s.title, live: s.is_published === true && s.status === 'published', slides: s.slides ?? [],
        cover: s.cover_illustration_url, generatedAt: s.illustration_generated_at, share: await jpg(s),
        source: source || KNOWN_PUBLICATIONS[domain] || domain || null,
        sourceDate: ta.shared_article_content?.published_at ?? null, arrival: ta.created_at ?? null,
      };
    },
    async finish(id, status, detail) {
      await db.from('feed_slack_sends').update({ status, detail, finished_at: new Date().toISOString() }).eq('id', id);
    },
    async switchOff(topicId, reason) {
      await db.from('feed_slack').update({ enabled: false, off_reason: reason }).eq('topic_id', topicId);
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
    async logFailure(topicId, feedName, reason) {
      await db.from('system_logs').insert({ level: 'error', message: SLACK_FAILED_MESSAGE, function_name: 'slack-send', context: { topic_id: topicId, feed: feedName, reason } });
    },
  };
}
export { SLACK };
