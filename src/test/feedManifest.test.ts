import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildFeedManifest, feedShortName, feedInstallHead, findFeedInstallBranding, type FeedInstallBranding } from '@/lib/feedManifest';
import { feedManifestTopic } from '@/lib/shareMeta';
import { restoreCuratrIcons, setFeedIcons } from '@/lib/documentIcons';

const eastbourne: FeedInstallBranding = {
  id: 'd224e606-1a4c-4713-8135-1d30e2d6d0c6', slug: 'eastbourne', name: 'Eastbourne Briefing',
  brandColor: '#58ffbc', backgroundColor: null,
  iconUrl: 'https://fpoywkjgdapgjtdeooak.supabase.co/storage/v1/object/public/topic-icons/eastbourne/icon.webp',
  icon192: null, icon512: null,
};
const lisbon: FeedInstallBranding = {
  id: 'aa51af2f-2d3b-48d0-a3e3-d077c5d94fac', slug: 'whats-on-lisbon', name: 'Whats on Lisbon',
  brandColor: '#d97724', backgroundColor: null, iconUrl: null, icon192: null, icon512: null,
};
afterEach(() => vi.unstubAllGlobals());

describe('same-origin feed manifests', () => {
  it.each([eastbourne, lisbon])('validates $name', feed => {
    const manifest = buildFeedManifest(feed, 'https://curatr.pro');
    expect(manifest.name).toBe(feed.name);
    expect(Array.from(manifest.short_name).length).toBeLessThanOrEqual(12);
    expect(manifest.id).toBe(`/pwa/feed/${feed.id}`);
    expect(manifest.start_url).toBe(`https://curatr.pro/@${feed.slug}?source=pwa`);
    expect(manifest.scope).toBe(`https://curatr.pro/@${feed.slug}`);
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe(feed.brandColor);
    expect(manifest.background_color).toBe('#22272b');
    expect(manifest.icons).toHaveLength(4);
    expect(manifest.icons.map(icon => [icon.sizes, icon.purpose])).toEqual([
      ['192x192', 'any'], ['192x192', 'maskable'], ['512x512', 'any'], ['512x512', 'maskable'],
    ]);
    for (const icon of manifest.icons) {
      expect(icon.type).toBe('image/png');
      expect(new URL(icon.src).origin).toBe('https://curatr.pro');
    }
  });
  it('uses absolute Curatr PNG icons when a feed has no icon, not its logo or a placeholder', () => {
    const manifest = buildFeedManifest(lisbon, 'https://curatr.pro');
    expect(manifest.icons.map(icon => icon.src)).toEqual([
      'https://curatr.pro/curatr-icon-192.png', 'https://curatr.pro/@whats-on-lisbon/install-icon-192.png?purpose=maskable',
      'https://curatr.pro/curatr-icon.png', 'https://curatr.pro/@whats-on-lisbon/install-icon-512.png?purpose=maskable',
    ]);
  });
  it('keeps install identity stable after display-name and handle changes', () => {
    const original = buildFeedManifest(eastbourne, 'https://curatr.pro');
    const renamed = buildFeedManifest({ ...eastbourne, name: 'New feed name', slug: 'new-handle' }, 'https://curatr.pro');
    expect(renamed.id).toBe(original.id);
    expect(renamed.start_url).toBe('https://curatr.pro/@new-handle?source=pwa');
  });
  it('follows the actual host in preview, not Supabase or a hard-coded production host', () => {
    const m = buildFeedManifest(eastbourne, 'https://preview.example.com');
    expect(new URL(m.start_url).origin).toBe('https://preview.example.com');
    expect(new URL(m.scope).origin).toBe('https://preview.example.com');
  });
  it('uses the saved feed background, including the follow-brand option', () => {
    expect(buildFeedManifest({ ...eastbourne, backgroundColor: '#F1ECE2' }, 'https://curatr.pro').background_color).toBe('#f1ece2');
    expect(buildFeedManifest({ ...eastbourne, backgroundColor: 'brand' }, 'https://curatr.pro').background_color).toBe('#58ffbc');
  });
});

describe('install head from existing loader data', () => {
  it('preserves the server touch icon when favicons update or restore after navigation', () => {
    const manifest = document.createElement('link'); manifest.rel = 'manifest'; manifest.href = '/@eastbourne/manifest.webmanifest';
    const touch = document.createElement('link'); touch.rel = 'apple-touch-icon'; touch.href = '/@eastbourne/install-icon-192.png';
    document.head.append(manifest, touch);
    try {
      setFeedIcons('https://example.com/tab.svg', 'https://example.com/old-touch.svg');
      expect(touch.getAttribute('href')).toBe('/@eastbourne/install-icon-192.png');
      expect(touch.isConnected).toBe(true);
      restoreCuratrIcons();
      expect(touch.getAttribute('href')).toBe('/@eastbourne/install-icon-192.png');
      expect(touch.isConnected).toBe(true);
    } finally { manifest.remove(); touch.remove(); }
  });
  it('finds the index loader branding without another feed lookup', () => {
    expect(findFeedInstallBranding([{ loaderData: { meta: { installation: eastbourne } } }])).toEqual(eastbourne);
  });
  it('finds branding on feed subpages', () => {
    expect(findFeedInstallBranding([{ loaderData: { installation: lisbon } }])).toEqual(lisbon);
  });
  it('points both public and legacy feed pages at the handle manifest', () => {
    const head = feedInstallHead(eastbourne);
    expect(head.links.find(link => link.rel === 'manifest')?.href).toBe('/@eastbourne/manifest.webmanifest');
    expect(head.links.find(link => link.rel === 'apple-touch-icon')?.href).toBe('/@eastbourne/install-icon-192.png');
    expect(head.title).toBe('Eastbourne Briefing');
    expect(head.theme).toBe('#58ffbc');
  });
  it('retains the default manifest and Curatr touch icon outside feed pages', () => {
    const head = feedInstallHead(null);
    expect(head.links.find(link => link.rel === 'manifest')?.href).toBe('/manifest.json');
    expect(head.links.find(link => link.rel === 'apple-touch-icon')?.href).toBe('/curatr-icon.png');
  });
});

describe('legacy and renamed feed lookup', () => {
  it('uses the shared current-feed rule before reading public branding', async () => {
    const requests: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      requests.push(url);
      if (url.endsWith('/rpc/resolve_feed_slug')) return Response.json('eastbourne');
      return Response.json([{
        id: eastbourne.id, slug: 'eastbourne', name: eastbourne.name,
        branding_config: {}, description: null, illustration_primary_color: null,
      }]);
    }));
    const topic = await feedManifestTopic('old-eastbourne');
    expect(topic?.slug).toBe('eastbourne');
    expect(requests[1]).toContain('slug=eq.eastbourne');
    expect(requests[1]).toContain('is_public=eq.true');
    expect(requests[1]).toContain('is_active=eq.true');
  });
  it('does not expose a private or missing feed', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.endsWith('/rpc/resolve_feed_slug') ? Response.json(null) : Response.json([])));
    expect(await feedManifestTopic('private-feed')).toBeNull();
  });
});
describe('install short names', () => {
  it('cuts Eastbourne Briefing at a word boundary', () => { expect(feedShortName('Eastbourne Briefing')).toBe('Eastbourne'); });
  it('keeps short names intact', () => { expect(feedShortName('Lisbon')).toBe('Lisbon'); });
  it('does not cut a single long word in half', () => { expect(feedShortName('Supercalifragilistic News')).toBe('Supercalifragilistic'); });
});
