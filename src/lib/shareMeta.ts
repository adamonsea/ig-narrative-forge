/**
 * Per-feed and per-story link previews (WhatsApp, Slack, iMessage, social).
 * Route loaders call these on the server, so the first HTML a link-preview
 * bot receives already carries the feed's own title, description and picture.
 * Reads only public topic/story fields with the publishable key.
 */
import { currentFeedSlug } from '../../supabase/functions/_shared/feedSlug';
import { isPublisherCopy, sharePictureUrl, storedFile } from './sharePicture';
import { feedInstallBranding, type FeedInstallBranding, type FeedInstallTopic } from './feedManifest';
export const SUPABASE_URL = "https://fpoywkjgdapgjtdeooak.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZwb3l3a2pnZGFwZ2p0ZGVvb2FrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTU1MTUzNDksImV4cCI6MjA3MTA5MTM0OX0.DHpoCA8Pn6YGy5JJBaRby937OikqvcB826H8gZXUtcI";
export const SITE_URL = "https://curatr.pro";

export interface ShareMeta {
  title: string;
  description: string;
  image: string | null;
  /** The picture's real size, when known. */
  imageWidth?: number;
  imageHeight?: number;
  url: string;
  installation?: FeedInstallBranding;
}

async function rest<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

type TopicRow = FeedInstallTopic;

const clip = (s: string, n = 200) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

async function topicBySlug(slug: string): Promise<TopicRow | null> {
  const rows = await rest<TopicRow[]>(
    `topics?slug=eq.${encodeURIComponent(slug)}&is_public=eq.true&is_active=eq.true&select=id,slug,name,description,branding_config,illustration_primary_color&limit=1`,
  );
  return rows?.[0] ?? null;
}

/** Same public branding lookup as share previews, resolving renamed feeds with the shared rule. */
export async function feedManifestTopic(slug: string): Promise<TopicRow | null> {
  const current = await currentFeedSlug({
    rpc: async (_name: string, args: { p_slug: string }) => {
      try {
        const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/resolve_feed_slug`, {
          method: 'POST',
          headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(args), signal: AbortSignal.timeout(1500),
        });
        return { data: response.ok ? await response.json() : null };
      } catch { return { data: null }; }
    },
  }, slug);
  return topicBySlug(current);
}

/** Preview for a feed page: its name, its description, its logo. */
export async function feedShareMeta(slug: string, path = ""): Promise<ShareMeta | null> {
  const t = await topicBySlug(slug);
  if (!t?.name) return null;
  return {
    title: t.name,
    description: clip(t.description || t.branding_config?.subheader || `The latest from ${t.name}, curated on Curatr.`),
    image: t.branding_config?.logo_url || t.branding_config?.icon_url || null,
    url: `${SITE_URL}/@${slug}${path}`,
    installation: feedInstallBranding(t),
  };
}

interface StoryPictureRow {
  id: string; title: string | null; cover_illustration_url: string | null;
  cover_share_url: string | null; cover_share_width: number | null; cover_share_height: number | null;
}

/**
 * A story's preview picture: its JPG copy with its real size (WebP fails in LinkedIn, Outlook and Slack).
 * A picture of ours with no copy yet goes through /api/public/share-picture, which makes and stores it.
 */
export function storyPreviewPicture(story: StoryPictureRow | null | undefined, fallback: string | null): Pick<ShareMeta, "image" | "imageWidth" | "imageHeight"> {
  const cover = story?.cover_illustration_url || null;
  if (story?.cover_share_url) {
    return {
      image: story.cover_share_url,
      ...(story.cover_share_width && story.cover_share_height ? { imageWidth: story.cover_share_width, imageHeight: story.cover_share_height } : {}),
    };
  }
  if (story && cover && storedFile(cover, SUPABASE_URL) && !isPublisherCopy(cover) && !sharePictureUrl(cover, null)) {
    return { image: `${SITE_URL}/api/public/share-picture/${story.id}` };
  }
  return { image: cover || fallback };
}

/** Preview for a story page: its headline and picture, under the feed's name. */
export async function storyShareMeta(slug: string, storyId: string): Promise<ShareMeta | null> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(storyId);
  const [t, rows] = await Promise.all([
    topicBySlug(slug),
    isUuid
      ? rest<StoryPictureRow[]>(
          `stories?id=eq.${storyId}&is_published=eq.true&select=id,title,cover_illustration_url,cover_share_url,cover_share_width,cover_share_height&limit=1`,
        )
      : Promise.resolve(null),
  ]);
  const story = rows?.[0];
  if (!t?.name && !story?.title) return null;
  return {
    title: story?.title ? `${story.title} | ${t?.name ?? "Curatr"}` : (t?.name ?? "Curatr"),
    description: clip(t?.description || `More from ${t?.name ?? "this feed"} on Curatr.`),
    ...storyPreviewPicture(story, t?.branding_config?.logo_url || null),
    url: `${SITE_URL}/@${slug}/story/${storyId}`,
    ...(t ? { installation: feedInstallBranding(t) } : {}),
  };
}

/** Head tags for a preview; feeds keep the root's site-wide tags when null. */
export function shareHead(meta: ShareMeta | null | undefined) {
  if (!meta) return {};
  const tags: Array<Record<string, string>> = [
    { title: meta.title },
    { name: "description", content: meta.description },
    { property: "og:title", content: meta.title },
    { property: "og:description", content: meta.description },
    { property: "og:url", content: meta.url },
    { name: "twitter:title", content: meta.title },
    { name: "twitter:description", content: meta.description },
  ];
  if (meta.image) {
    tags.push({ property: "og:image", content: meta.image }, { name: "twitter:image", content: meta.image });
    if (meta.imageWidth && meta.imageHeight) {
      tags.push({ property: "og:image:width", content: String(meta.imageWidth) }, { property: "og:image:height", content: String(meta.imageHeight) });
    }
  }
  return { meta: tags, links: [{ rel: "canonical", href: meta.url }] };
}

const renamed = new Map<string, string | null>();
/** Current slug for a renamed feed's old handle; null for live or unknown slugs. Cached per slug. */
export async function resolveRenamedFeed(slug: string): Promise<string | null> {
  if (renamed.has(slug)) return renamed.get(slug) ?? null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/resolve_feed_slug`, {
      method: "POST",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_slug: slug }),
      signal: AbortSignal.timeout(1500),
    });
    const value = res.ok ? ((await res.json()) as string | null) : null;
    // Never cache on the server: one isolate serves many requests and handles can change.
    if (typeof window !== "undefined") renamed.set(slug, value);
    return value;
  } catch {
    return null;
  }
}
