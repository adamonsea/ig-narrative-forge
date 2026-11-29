import { feedPath } from './feedHandle';
import { feedBrandPalette, type RGB } from './feedBrandColor';
import { DEFAULT_BACKGROUND, resolveSurface } from './feedSurfaces';

export interface FeedInstallBranding {
  id: string;
  slug: string;
  name: string;
  brandColor: string | null;
  backgroundColor: string | null;
  iconUrl: string | null;
  icon192: string | null;
  icon512: string | null;
}
export interface FeedInstallTopic {
  id: string;
  slug: string;
  name: string | null;
  description: string | null;
  illustration_primary_color: string | null;
  branding_config: {
    logo_url?: string | undefined;
    icon_url?: string | undefined;
    subheader?: string | undefined;
    primary_color?: string | undefined;
    feed_background_color?: string | undefined;
    icon_variants?: Record<string, string> | undefined;
  } | null;
}

export function feedInstallBranding(topic: FeedInstallTopic): FeedInstallBranding {
  const brand = topic.branding_config;
  return {
    id: topic.id, slug: topic.slug, name: topic.name || topic.slug,
    brandColor: brand?.primary_color || topic.illustration_primary_color || null,
    backgroundColor: brand?.feed_background_color || null,
    iconUrl: brand?.icon_url || null,
    icon192: brand?.icon_variants?.['pwa-192'] || brand?.icon_url || null,
    icon512: brand?.icon_variants?.['pwa-512'] || brand?.icon_url || null,
  };
}

const hex = (rgb: RGB): string => `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`;
export function feedInstallColours(feed: FeedInstallBranding) {
  return {
    theme: hex(feedBrandPalette(feed.brandColor).light.fill),
    background: hex(resolveSurface(feed.backgroundColor, feed.brandColor, DEFAULT_BACKGROUND)),
  };
}

function curatrInstallIcon(origin: string, size: 192 | 512) {
  return { src: new URL(size === 192 ? '/curatr-icon-192.png' : '/curatr-icon.png', origin).href, type: 'image/png' };
}

export function buildFeedManifest(feed: FeedInstallBranding, origin: string) {
  const path = feedPath(feed.slug);
  const colours = feedInstallColours(feed);
  return {
    name: feed.name,
    short_name: feedShortName(feed.name),
    // Stable even when either the feed's display name or handle changes.
    id: `/pwa/feed/${feed.id}`,
    start_url: new URL(`${path}?source=pwa`, origin).href,
    scope: new URL(path, origin).href,
    display: 'standalone',
    theme_color: colours.theme,
    background_color: colours.background,
    icons: ([192, 512] as const).flatMap(size => {
      // The install-only endpoint checks actual bytes and returns a square PNG,
      // including when an upload's filename disagrees with its real format.
      const icon = feed.icon192 || feed.icon512 || feed.iconUrl
        ? { src: new URL(feedPath(feed.slug, `/install-icon-${size}.png`), origin).href, type: 'image/png' }
        : curatrInstallIcon(origin, size);
      return (['any', 'maskable'] as const).map(purpose => ({ ...icon,
        src: purpose === 'maskable' ? new URL(`${feedPath(feed.slug, `/install-icon-${size}.png`)}?purpose=maskable`, origin).href : icon.src,
        sizes: `${size}x${size}`, purpose }));
    }),
  };
}

export function feedShortName(name: string): string {
  if (Array.from(name).length <= 12) return name;
  const words = name.trim().split(/\s+/);
  let short = words.shift() || name;
  for (const word of words) {
    if (Array.from(`${short} ${word}`).length > 12) break;
    short += ` ${word}`;
  }
  return short;
}

/** The root reads existing route-loader metadata, with no additional feed requests. */
export function findFeedInstallBranding(matches: readonly { loaderData?: unknown }[]): FeedInstallBranding | null {
  for (const match of [...matches].reverse()) {
    const data = match.loaderData as { installation?: FeedInstallBranding; meta?: { installation?: FeedInstallBranding } } | null | undefined;
    const installation = data?.installation ?? data?.meta?.installation;
    if (installation) return installation;
  }
  return null;
}

export function feedInstallHead(feed: FeedInstallBranding | null) {
  if (!feed) return {
    theme: '#000000', title: 'Curatr',
    links: [{ rel: 'manifest', href: '/manifest.json' }, { rel: 'apple-touch-icon', href: '/curatr-icon.png', sizes: '512x512' }],
  };
  const icon = feed.icon192 || feed.icon512 || feed.iconUrl
    ? { src: feedPath(feed.slug, '/install-icon-192.png') }
    : { src: '/curatr-icon-192.png' };
  return {
    theme: feedInstallColours(feed).theme, title: feed.name,
    links: [
      { rel: 'manifest', href: feedPath(feed.slug, '/manifest.webmanifest') },
      { rel: 'apple-touch-icon', href: icon.src, sizes: '192x192' },
    ],
  };
}