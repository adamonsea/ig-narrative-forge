import { afterEach, describe, expect, it, vi } from 'vitest';
import { inflateSync } from 'node:zlib';
import { feedInstallIconResponse, renderInstallIcon, trustedInstallIconUrl } from '@/lib/feedInstallIcon.server';

const supabaseOrigin = 'https://fpoywkjgdapgjtdeooak.supabase.co';
const source = `${supabaseOrigin}/storage/v1/object/public/topic-icons/test/icon.webp`;
vi.mock('@/lib/shareMeta', () => ({
  SUPABASE_URL: 'https://fpoywkjgdapgjtdeooak.supabase.co',
  feedManifestTopic: async () => ({ id: 'test-feed', slug: 'test', name: 'Test', description: null,
    illustration_primary_color: null, branding_config: { icon_url: 'https://fpoywkjgdapgjtdeooak.supabase.co/storage/v1/object/public/topic-icons/test/icon.webp' } }),
}));
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 302 302"><rect width="302" height="302" fill="#58ffbc"/></svg>';
afterEach(() => vi.unstubAllGlobals());

describe('real install image formats and sizes', () => {
  it.each([192, 512] as const)('pads the maskable %s icon with an opaque feed background', async size => {
    const png = await renderInstallIcon(new TextEncoder().encode(svg), 'image/svg+xml', size, '#123456');
    const { PhotonImage } = await import('@cf-wasm/photon/node');
    const image = PhotonImage.new_from_byteslice(png);
    try {
      const pixels = image.get_raw_pixels();
      expect(Array.from(pixels.subarray(0, 4))).toEqual([18, 52, 86, 255]);
      const center = ((size / 2) * size + size / 2) * 4;
      expect(Array.from(pixels.subarray(center, center + 4))).toEqual([88, 255, 188, 255]);
      const edge = (Math.floor(size * 0.2) * size + Math.floor(size / 2)) * 4;
      expect(Array.from(pixels.subarray(edge, edge + 4))).toEqual([18, 52, 86, 255]);
    } finally { image.free(); }
  });
  it.each([
    ['image/png', 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAX0lEQVR4nO3PQQ0AIBDAMMC/50MEj4ZkVbDtWX87OuBVA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA9oFUoUBf3Xr7AgAAAAASUVORK5CYII='],
    ['image/webp', 'UklGRlYAAABXRUJQVlA4IEoAAAAQBACdASpAAEAAPm02mEkkIyKhIggAgA2JaQB2APwAACBupqAK8QtyAAD+8JtD//5BcsLrka///ID/kB/yA//j3xbjo8cQgAAAAA=='],
    ['image/jpeg', '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCABAAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDi6KKK+ZP3EKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//Z'],
  ])('preserves visible artwork while converting %s to PNG', async (mime, encoded) => {
    const png = await renderInstallIcon(new Uint8Array(Buffer.from(encoded, 'base64')), mime, 192);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const chunks: Buffer[] = [];
    for (let offset = 8; offset < png.length;) {
      const length = view.getUint32(offset);
      const type = new TextDecoder().decode(png.subarray(offset + 4, offset + 8));
      if (type === 'IDAT') chunks.push(Buffer.from(png.subarray(offset + 8, offset + 8 + length)));
      offset += length + 12;
    }
    const pixels = inflateSync(Buffer.concat(chunks));
    expect(pixels[1]).toBeGreaterThan(240);
    expect(pixels[2]).toBeLessThan(10);
    expect(pixels[3]).toBeLessThan(10);
    expect(pixels[4]).toBe(255);
  });
  it.each([192, 512] as const)('renders SVG bytes as an actual %s-square PNG', async size => {
    const bytes = await renderInstallIcon(new TextEncoder().encode(svg), 'image/svg+xml', size);
    expect(Array.from(bytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(16)).toBe(size);
    expect(view.getUint32(20)).toBe(size);
  });
  it('checks real content even when the filename incorrectly says WebP', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } })));
    const response = await feedInstallIconResponse(new Request('https://curatr.pro/@test/install-icon-192.png'), 'test', 192);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });
  it('uses a Curatr fallback when a saved image cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    const response = await feedInstallIconResponse(new Request('https://curatr.pro/@test/install-icon-512.png'), 'test', 512);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://curatr.pro/curatr-icon.png');
  });
});

describe('install icon fetch safety', () => {
  it('accepts only this project’s public asset store', () => {
    expect(trustedInstallIconUrl(source)?.href).toBe(source);
    for (const url of ['http://127.0.0.1/icon.png', 'http://169.254.169.254/icon.png', `${supabaseOrigin}/auth/v1/user`,
      'https://other.example/icon.png', 'https://user:password@fpoywkjgdapgjtdeooak.supabase.co/storage/v1/object/public/icon.png']) {
      expect(trustedInstallIconUrl(url)).toBeNull();
    }
  });
  it('does not follow image redirects', async () => {
    const fetch = vi.fn(async (_input: unknown, _options?: RequestInit) => new Response(null, { status: 302 }));
    vi.stubGlobal('fetch', fetch);
    await feedInstallIconResponse(new Request('https://curatr.pro/@test/install-icon-192.png'), 'test', 192);
    expect(fetch.mock.calls[0]?.[1]?.redirect).toBe('error');
  });
  it('refuses raster dimensions above 2048 before decoding', async () => {
    const bytes = new Uint8Array(24);
    const view = new DataView(bytes.buffer); view.setUint32(16, 3000); view.setUint32(20, 3000);
    await expect(renderInstallIcon(bytes, 'image/png', 192)).rejects.toThrow('Unsupported icon size');
  });
  it('falls back before reading an image larger than 1MB', async () => {
    const response = new Response('not-read', { headers: { 'Content-Type': 'image/png', 'Content-Length': '1048577' } });
    const stream = response.body;
    if (!stream) throw new Error('Missing test response body');
    const read = vi.spyOn(stream, 'getReader');
    vi.stubGlobal('fetch', vi.fn(async () => response));
    const result = await feedInstallIconResponse(new Request('https://curatr.pro/@test/install-icon-192.png'), 'test', 192);
    expect(result.status).toBe(307);
    expect(read).not.toHaveBeenCalled();
  });
  it('refuses external resources embedded in SVG', async () => {
    const malicious = '<svg xmlns="http://www.w3.org/2000/svg"><image href="http://169.254.169.254/latest"/></svg>';
    await expect(renderInstallIcon(new TextEncoder().encode(malicious), 'image/svg+xml', 192)).rejects.toThrow('Unsupported icon');
  });
});