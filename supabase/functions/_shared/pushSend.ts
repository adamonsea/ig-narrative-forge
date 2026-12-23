// Reader notifications: the IO. Rules are in pushRules.ts.
// Logs counts and status codes only, never endpoints, keys or emails.
import webpush from "npm:web-push@3.6.7";
import { createECDH } from "node:crypto";
import { Buffer } from "node:buffer";
import { DEFAULT_VAPID_SUBJECT } from "./brandConfig.ts";
import {
  PUSH, cleanSubject, distinctDevices, matchesType, runBatch,
  type BatchResult, type PushPayload, type RoundupType, type StoredSub,
} from "./pushRules.ts";

const unpad = (s: string) => s.trim().replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** The server's public key, only when it truly belongs to the private key. Never returns the private key. */
export function serverPublicKey(): string | null {
  try {
    const pub = unpad(Deno.env.get('VAPID_PUBLIC_KEY') ?? '');
    const priv = unpad(Deno.env.get('VAPID_PRIVATE_KEY') ?? '');
    if (!pub || !priv) return null;
    const e = createECDH('prime256v1');
    e.setPrivateKey(Buffer.from(priv, 'base64url'));
    return unpad(Buffer.from(e.getPublicKey()).toString('base64url')) === pub ? pub : null;
  } catch { return null; }
}

export interface SignupRow { id: string; push_subscription: StoredSub | null; notification_type?: string | null; frequency?: string | null }

// deno-lint-ignore no-explicit-any
export async function loadDevices(supabase: any, topicId: string, want: 'instant' | RoundupType): Promise<SignupRow[]> {
  const { data, error } = await supabase.from('topic_newsletter_signups')
    .select('id, push_subscription, notification_type, frequency')
    .eq('topic_id', topicId).eq('is_active', true).not('push_subscription', 'is', null);
  if (error) throw new Error('Could not read sign-ups');
  return ((data ?? []) as SignupRow[]).filter((r) => matchesType(r, want));
}

/** Sends one payload to these rows' devices and switches off only devices that have gone. */
// deno-lint-ignore no-explicit-any
export async function sendPush(supabase: any, rows: SignupRow[], payload: PushPayload, ttl: number): Promise<BatchResult> {
  const devices = distinctDevices(rows);
  const pub = serverPublicKey();
  if (!pub) {
    console.error('push: server key pair does not match, nothing sent');
    return { devices: devices.length, delivered: 0, gone: 0, failed: devices.length, goneIds: [], statuses: { key_pair: devices.length }, stopped: true };
  }
  webpush.setVapidDetails(cleanSubject(Deno.env.get('VAPID_SUBJECT'), DEFAULT_VAPID_SUBJECT), pub, unpad(Deno.env.get('VAPID_PRIVATE_KEY') ?? ''));
  const body = JSON.stringify(payload);
  const res = await runBatch(devices, async (d) => {
    try {
      // deno-lint-ignore no-explicit-any
      const r = await webpush.sendNotification(d.sub as any, body, { TTL: ttl, timeout: PUSH.timeoutMs });
      return { status: r.statusCode };
    } catch (e) {
      // deno-lint-ignore no-explicit-any
      const x = e as any;
      return { status: Number(x?.statusCode) || 0, retryAfter: x?.headers?.['retry-after'] ?? null };
    }
  });
  if (res.goneIds.length) {
    await supabase.from('topic_newsletter_signups').update({ is_active: false, updated_at: new Date().toISOString() }).in('id', res.goneIds);
  }
  console.log('push: sent', JSON.stringify({ devices: res.devices, delivered: res.delivered, gone: res.gone, failed: res.failed, statuses: res.statuses, stopped: res.stopped }));
  return res;
}
