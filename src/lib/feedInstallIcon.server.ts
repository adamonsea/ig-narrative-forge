import { SUPABASE_URL, feedManifestTopic } from './shareMeta';
import { feedInstallBranding, feedInstallColours } from './feedManifest';

const MAX_ICON_BYTES = 1024 * 1024;

/** Only the public asset store; no caller-supplied URL, private network or redirects. */
export function trustedInstallIconUrl(raw: string | null): URL | null {
  try {
    const url = new URL(raw || '');
    if (url.origin !== SUPABASE_URL || url.username || url.password ||
      !url.pathname.startsWith('/storage/v1/object/public/')) return null;
    return url;
  } catch { return null; }
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

/** Inspect dimensions before decoding compressed raster data into Worker memory. */
export function rasterInstallDimensions(bytes: Uint8Array, mime: string): [number, number] | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (mime === 'image/png') return [v.getUint32(16), v.getUint32(20)];
    if (mime === 'image/gif') return [v.getUint16(6, true), v.getUint16(8, true)];
    if (mime === 'image/webp') {
      const kind = new TextDecoder().decode(bytes.subarray(12, 16));
      if (kind === 'VP8 ') return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
      if (kind === 'VP8L') { const bits = v.getUint32(21, true); return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]; }
      if (kind === 'VP8X') return [(v.getUint32(24, true) & 0xffffff) + 1, (v.getUint32(27, true) & 0xffffff) + 1];
    }
    if (mime === 'image/jpeg') {
      let offset = 2;
      while (offset + 7 < bytes.length) {
        if (bytes[offset] !== 0xff) return null;
        while (bytes[offset] === 0xff) offset += 1;
        const marker = bytes[offset]; offset += 1;
        if (marker === undefined) return null;
        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) return [v.getUint16(offset + 5), v.getUint16(offset + 3)];
        const length = v.getUint16(offset);
        if (length < 2) return null;
        offset += length;
      }
    }
  } catch { return null; }
  return null;
}

/** Converts install assets only; never changes the uploaded feed artwork. */
export async function renderInstallIcon(bytes: Uint8Array, mime: string, size: 192 | 512, maskBackground?: string): Promise<Uint8Array> {
  let svg: string;
  const text = new TextDecoder().decode(bytes);
  if (mime === 'image/svg+xml' || /^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)) {
    if (/<!DOCTYPE|<!ENTITY|(?:href\s*=\s*["'](?:https?:|\/\/|file:))|url\(\s*["']?https?:/i.test(text)) throw new Error('Unsupported icon');
    svg = text.replace(/<svg\b([^>]*)>/i, (_tag, attributes: string) =>
      `<svg${attributes.replace(/\s(?:width|height)\s*=\s*["'][^"']*["']/gi, '')} width="${size}" height="${size}">`);
  } else if (['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime)) {
    const dimensions = rasterInstallDimensions(bytes, mime);
    if (!dimensions || dimensions.some(d => d < 1 || d > 2048)) throw new Error('Unsupported icon size');
    const { PhotonImage, initPhoton, resize, SamplingFilter } = import.meta.env.PROD
      ? await import('@cf-wasm/photon/workerd')
      : await import('@cf-wasm/photon/node');
    await initPhoton.ensure();
    const input = PhotonImage.new_from_byteslice(bytes);
    let png: Uint8Array;
    try {
      const ratio = Math.min(size / input.get_width(), size / input.get_height());
      const output = resize(input, Math.max(1, Math.round(input.get_width() * ratio)), Math.max(1, Math.round(input.get_height() * ratio)), SamplingFilter.Lanczos3);
      try { png = output.get_bytes().slice(); } finally { output.free(); }
    } finally { input.free(); }
    svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}"><image width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,${base64(png)}"/></svg>`;
  } else throw new Error('Unsupported icon');
  if (maskBackground) {
    if (!/^#[0-9a-f]{6}$/i.test(maskBackground)) throw new Error('Invalid background');
    // A square occupying 56% fits entirely inside Android's central 80%-diameter safe circle.
    svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}"><rect width="100%" height="100%" fill="${maskBackground}"/><image x="22%" y="22%" width="56%" height="56%" xlink:href="data:image/svg+xml;base64,${base64(new TextEncoder().encode(svg))}"/></svg>`;
  }
  // Explicit edge entrypoint in production: WASM is bundled, not fetched or compiled at runtime.
  const { Resvg } = import.meta.env.PROD
    ? await import('@cf-wasm/resvg/workerd')
    : await import('@cf-wasm/resvg/node');
  const renderer = await Resvg.async(svg, { fitTo: { mode: 'width', value: size } });
  try { return renderer.render().asPng().slice(); } finally { renderer.free(); }
}

export async function feedInstallIconResponse(request: Request, slug: string, size: 192 | 512): Promise<Response> {
  const topic = await feedManifestTopic(slug);
  if (!topic) return new Response('Feed not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const feed = feedInstallBranding(topic);
  const maskable = new URL(request.url).searchParams.get('purpose') === 'maskable';
  const source = trustedInstallIconUrl((size === 192 ? feed.icon192 : feed.icon512) || feed.iconUrl || feed.icon192 || feed.icon512);
  const fallback = () => new Response(null, {
    status: 307,
    headers: { Location: new URL(size === 192 ? '/curatr-icon-192.png' : '/curatr-icon.png', request.url).href, 'Cache-Control': 'public, max-age=300' },
  });
  if (!source && !maskable) return fallback();
  try {
    const response = await fetch(source || new URL(size === 192 ? '/curatr-icon-192.png' : '/curatr-icon.png', request.url), { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok || Number(response.headers.get('content-length') || 0) > MAX_ICON_BYTES) {
      await response.body?.cancel();
      return fallback();
    }
    const reader = response.body?.getReader();
    if (!reader) return fallback();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_ICON_BYTES) { await reader.cancel(); return fallback(); }
      chunks.push(value);
    }
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
    const type = (response.headers.get('content-type') || '').split(';')[0]?.trim() || '';
    const png = await renderInstallIcon(body, type, size, maskable ? feedInstallColours(feed).background : undefined);
    return new Response(png as BodyInit, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return fallback(); }
}