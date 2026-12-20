// Every link, picture address and colour the widget puts into HTML attributes passes through here,
// so stored content can never carry script into a host site, even for embeds running an older widget.js.

/** http(s) only, quotes and angle brackets percent-encoded; anything else becomes null. */
export function safeLink(v: unknown): string | null {
  if (typeof v !== 'string' || !/^https?:\/\//i.test(v.trim())) return null;
  try {
    const u = new URL(v.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.href.replace(/"/g, '%22').replace(/'/g, '%27').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/`/g, '%60');
  } catch {
    return null;
  }
}

/** Hex colours only; anything else falls back to the widget default. */
export function safeColour(v: unknown, fallback = '#3b82f6'): string {
  return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.trim()) ? v.trim() : fallback;
}

const LINK_KEYS = ['url', 'source_url', 'image_url', 'thumb_url', 'logo_url', 'icon_url'];

/** Clean one item (story, event or feed) in place-safe copy. */
// deno-lint-ignore no-explicit-any
export function safeItem<T extends Record<string, any>>(item: T): T {
  const out: Record<string, unknown> = { ...item };
  for (const k of LINK_KEYS) if (k in out && out[k] != null) out[k] = safeLink(out[k]);
  if ('brand_color' in out) out.brand_color = safeColour(out.brand_color);
  if (typeof out.id === 'string' && !/^[0-9a-zA-Z_-]+$/.test(out.id)) out.id = '';
  return out as T;
}
