export const LOGO_SIZES = { header: [1200, 360], thumbnail: [200, 60], email: [600, 180] } as const;
export const ICON_SIZES = { 'pwa-512': [512, 512], 'pwa-192': [192, 192], favicon: [64, 64], widget: [96, 96], notification: [192, 192] } as const;

/** Sniff bytes: legacy uploads sometimes labelled PNG/JPEG as WebP. */
export function imageMime(bytes: Uint8Array): string {
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  const text = new TextDecoder().decode(bytes.slice(0, 4096));
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'image/webp';
  if (/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text)) return 'image/svg+xml';
  throw new Error('Use PNG, JPG, WebP or SVG.');
}
export function extension(mime: string): string {
  return ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' } as Record<string, string>)[mime] || 'png';
}
export function assertSafeSvg(bytes: Uint8Array): void {
  const text = new TextDecoder().decode(bytes);
  if (/<(?:script|foreignObject|iframe|object|embed)\b|\bon\w+\s*=|(?:href|src)\s*=\s*["']?(?:https?:|\/\/|javascript:|data:)|<!ENTITY|<!DOCTYPE/i.test(text)) {
    throw new Error('Use an SVG without scripts or external content.');
  }
}
export function transformUrl(original: string, width: number, height: number): string {
  const url = new URL(original);
  url.pathname = url.pathname.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/');
  url.search = new URLSearchParams({ width: String(width), height: String(height), resize: 'contain', quality: '90' }).toString();
  return url.href;
}
