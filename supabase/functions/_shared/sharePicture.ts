/**
 * The JPG copy of a story picture, for places that can't show WebP (Slack, link previews, RSS, email).
 * Made from the stored picture by our own storage, saved beside it with the same name and .jpg, and
 * recorded on the story with its real size. The feed and site keep the WebP. No picture is ever redrawn.
 * A database trigger (clear_stale_share_copy) clears the record when a cover changes without a new copy.
 */
export const SHARE = { maxSide: 1200, qualities: [82, 72, 60, 48], maxBytes: 300_000, timeoutMs: 15_000 } as const;
const PUBLIC = '/storage/v1/object/public/';
const RENDER = '/storage/v1/render/image/public/';

export interface ShareCopy { cover_share_url: string; cover_share_width: number; cover_share_height: number; cover_share_bytes: number }
export const NO_SHARE_COPY = { cover_share_url: null, cover_share_width: null, cover_share_height: null, cover_share_bytes: null } as const;
export type ShareFields = ShareCopy | typeof NO_SHARE_COPY;

/** Where a stored picture lives, or null for anything outside our storage. */
export function storedFile(url: string | null | undefined, supabaseUrl: string): { bucket: string; path: string } | null {
  const base = `${supabaseUrl.replace(/\/$/, '')}${PUBLIC}`;
  if (!url || !supabaseUrl || !url.startsWith(base)) return null;
  const rest = (url.slice(base.length).split('?')[0] ?? '');
  const cut = rest.indexOf('/');
  if (cut < 1 || cut === rest.length - 1) return null;
  return { bucket: rest.slice(0, cut), path: decodeURIComponent(rest.slice(cut + 1)) };
}

/** A copied publisher photo keeps its credit and never gets a share copy. */
export const isPublisherCopy = (url: string) => /\/publisher-[^/]*\.[a-z]+$/i.test(url.split('?')[0] ?? '');

/** Same folder, same name, .jpg. A picture that is already a JPG gets "-share.jpg" so the two never collide. */
export function shareCopyPath(path: string): string {
  const dot = path.lastIndexOf('.');
  const stem = dot > path.lastIndexOf('/') ? path.slice(0, dot) : path;
  const ext = dot > path.lastIndexOf('/') ? path.slice(dot + 1).toLowerCase() : '';
  return ext === 'jpg' || ext === 'jpeg' ? `${stem}-share.jpg` : `${stem}.jpg`;
}

/** Width and height read from a JPEG's own header; null when the bytes are not a JPEG. */
export function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1] ?? 0;
    if (m === 0xff) { i++; continue; }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    const len = ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const height = ((b[i + 5] ?? 0) << 8) | (b[i + 6] ?? 0), width = ((b[i + 7] ?? 0) << 8) | (b[i + 8] ?? 0);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Our storage's own JPG rendering of a stored picture, longest side capped. Asked for as a client that takes no WebP. */
export const shareSourceUrl = (coverUrl: string, quality: number) =>
  `${(coverUrl.split('?')[0] ?? '').replace(PUBLIC, RENDER)}?width=${SHARE.maxSide}&height=${SHARE.maxSide}&resize=contain&quality=${quality}`;

/** Makes and stores the JPG copy. Null when the picture isn't ours, is a publisher photo, or no real JPG under the limit came back. */
export async function makeShareCopy(db: any, supabaseUrl: string, coverUrl: string | null | undefined, fetchImpl: Fetch = fetch): Promise<ShareCopy | null> {
  const file = storedFile(coverUrl, supabaseUrl);
  if (!file || !coverUrl || isPublisherCopy(coverUrl)) return null;
  try {
    for (const quality of SHARE.qualities) {
      const res = await fetchImpl(shareSourceUrl(coverUrl, quality), { headers: { Accept: 'image/jpeg' }, signal: AbortSignal.timeout(SHARE.timeoutMs) });
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      const size = jpegSize(bytes);
      if (!size) return null;
      if (bytes.length > SHARE.maxBytes || Math.max(size.width, size.height) > SHARE.maxSide) continue;
      const path = shareCopyPath(file.path);
      const { error } = await db.storage.from(file.bucket).upload(path, bytes, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: true });
      if (error) return null;
      return {
        cover_share_url: `${supabaseUrl.replace(/\/$/, '')}${PUBLIC}${file.bucket}/${path.split('/').map(encodeURIComponent).join('/')}`,
        cover_share_width: size.width, cover_share_height: size.height, cover_share_bytes: bytes.length,
      };
    }
  } catch { /* no copy: callers carry on without one */ }
  return null;
}

/** The fields to write alongside cover_illustration_url: the new copy, or cleared when there is none. */
export async function shareFields(db: any, supabaseUrl: string, coverUrl: string | null | undefined, fetchImpl: Fetch = fetch): Promise<ShareFields> {
  return (await makeShareCopy(db, supabaseUrl, coverUrl, fetchImpl)) ?? NO_SHARE_COPY;
}

export interface ShareStory { id: string; cover_illustration_url: string | null; cover_share_url?: string | null; cover_share_width?: number | null; cover_share_height?: number | null; cover_share_bytes?: number | null }

/** The story's JPG copy, made and stored the first time it is needed. Saved only if the cover is still the one it was made from. */
export async function ensureShareCopy(db: any, supabaseUrl: string, s: ShareStory, fetchImpl: Fetch = fetch): Promise<ShareCopy | null> {
  if (s.cover_share_url) {
    return { cover_share_url: s.cover_share_url, cover_share_width: s.cover_share_width ?? 0, cover_share_height: s.cover_share_height ?? 0, cover_share_bytes: s.cover_share_bytes ?? 0 };
  }
  const copy = await makeShareCopy(db, supabaseUrl, s.cover_illustration_url, fetchImpl);
  if (!copy) return null;
  const { data } = await db.from('stories').update(copy).eq('id', s.id).eq('cover_illustration_url', s.cover_illustration_url).select('id');
  return (data ?? []).length ? copy : null;
}

/** Removes a JPG copy's file when its picture is deleted. Never throws. */
export async function removeShareCopy(db: any, supabaseUrl: string, shareUrl: string | null | undefined): Promise<void> {
  const file = storedFile(shareUrl, supabaseUrl);
  if (!file) return;
  try { await db.storage.from(file.bucket).remove([file.path]); } catch { /* tidy-up only */ }
}

/** A picture link safe for places that can't show WebP: the JPG copy, else the picture itself when it is already PNG, JPG or GIF. */
export function sharePictureUrl(cover: string | null | undefined, share: string | null | undefined): string | null {
  if (share) return share;
  return cover && /\.(png|jpe?g|gif)$/i.test(cover.split('?')[0] ?? '') ? cover : null;
}
