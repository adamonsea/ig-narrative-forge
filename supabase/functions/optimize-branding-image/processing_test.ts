import { assertEquals, assertThrows } from 'https://deno.land/std@0.192.0/testing/asserts.ts';
import { imageMime, assertSafeSvg, transformUrl, LOGO_SIZES, ICON_SIZES } from './processing.ts';
Deno.test('real PNG and JPEG bytes are not mislabelled WebP', () => {
  assertEquals(imageMime(new Uint8Array([137,80,78,71])), 'image/png');
  assertEquals(imageMime(new Uint8Array([255,216,255])), 'image/jpeg');
  assertEquals(imageMime(new TextEncoder().encode('RIFF0000WEBP')), 'image/webp');
  assertThrows(() => imageMime(new TextEncoder().encode('<html>error</html>')));
});
Deno.test('SVG is retained but scripts and remote resources are refused', () => {
  const safe = new TextEncoder().encode('<svg viewBox="0 0 10 10"><path d="M0 0"/></svg>');
  assertEquals(imageMime(safe), 'image/svg+xml');
  assertSafeSvg(safe);
  for (const content of ['<script/>', '<image href="https://example.com/a"/>', '<path onload="alert(1)"/>']) {
    assertThrows(() => assertSafeSvg(new TextEncoder().encode(`<svg>${content}</svg>`)));
  }
});
Deno.test('resizing preserves the artwork with contain and adequate high-density sizes', () => {
  const url = new URL(transformUrl('https://x.supabase.co/storage/v1/object/public/topic-logos/feed/logo.png', 1200, 360));
  assertEquals(url.pathname, '/storage/v1/render/image/public/topic-logos/feed/logo.png');
  assertEquals(url.searchParams.get('resize'), 'contain');
  assertEquals(url.searchParams.get('width'), '1200');
  assertEquals(LOGO_SIZES.header, [1200,360]);
  assertEquals(ICON_SIZES['pwa-512'], [512,512]);
});
