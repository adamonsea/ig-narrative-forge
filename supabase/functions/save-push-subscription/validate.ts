/** Pure checks for a browser push sign-up (tested in validate.test.ts). */
export type PushType = 'instant' | 'daily' | 'weekly';

export interface PushRequest {
  topicId: string;
  notificationType: PushType;
  subscription: { endpoint: string; expirationTime: number | null; keys: { p256dh: string; auth: string } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^[A-Za-z0-9_\-=+/]{8,200}$/;

/** Returns the cleaned request, or an error sentence. */
export function parsePushRequest(body: unknown): PushRequest | { error: string } {
  const b = (body ?? {}) as Record<string, any>;
  if (typeof b.topicId !== 'string' || !UUID.test(b.topicId)) return { error: 'Invalid topic' };
  const type = b.notificationType ?? 'weekly';
  if (!['instant', 'daily', 'weekly'].includes(type)) return { error: 'Invalid notification type' };
  const s = b.subscription ?? {};
  let url: URL;
  try { url = new URL(String(s.endpoint ?? '')); } catch { return { error: 'Invalid subscription' }; }
  if (url.protocol !== 'https:' || String(s.endpoint).length > 1000) return { error: 'Invalid subscription' };
  const p256dh = s.keys?.p256dh, auth = s.keys?.auth;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || !KEY.test(p256dh) || !KEY.test(auth)) {
    return { error: 'Invalid subscription' };
  }
  const exp = typeof s.expirationTime === 'number' ? s.expirationTime : null;
  return { topicId: b.topicId, notificationType: type, subscription: { endpoint: url.toString(), expirationTime: exp, keys: { p256dh, auth } } };
}

export interface DeviceProof { endpoint: string; auth: string }

/** A device's proof that a sign-up is its own: its endpoint and auth secret, both required. */
export function parseProof(v: unknown): DeviceProof | null {
  const p = (v ?? {}) as Record<string, any>;
  const endpoint = p.endpoint, auth = p.auth ?? p.keys?.auth;
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || typeof auth !== 'string' || !KEY.test(auth)) return null;
  let url: URL;
  try { url = new URL(endpoint); } catch { return null; }
  return url.protocol === 'https:' ? { endpoint: url.toString(), auth } : null;
}

export interface DeviceRequest { action: 'status' | 'off'; topicId: string; proof: DeviceProof; notificationType: PushType | null }

/** Read back or switch off one device's own notifications for one feed. */
export function parseDeviceRequest(body: unknown): DeviceRequest | { error: string } {
  const b = (body ?? {}) as Record<string, any>;
  if (b.action !== 'status' && b.action !== 'off') return { error: 'Invalid action' };
  if (typeof b.topicId !== 'string' || !UUID.test(b.topicId)) return { error: 'Invalid topic' };
  const proof = parseProof(b.device);
  if (!proof) return { error: 'Invalid device' };
  const t = b.notificationType;
  if (t != null && !['instant', 'daily', 'weekly'].includes(t)) return { error: 'Invalid notification type' };
  return { action: b.action, topicId: b.topicId, proof, notificationType: t ?? null };
}
