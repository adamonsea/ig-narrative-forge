// access: public — reader-facing or public data only; never returns a private feed's content.
// Public: a reader's browser-notification sign-up for a public feed.
//   action "key"    -> the server's public key (the one key readers subscribe with)
//   action "status" -> which notifications this one device has on for this feed
//   action "off"    -> switch this one device's notifications off for this feed
//   (no action)     -> save a sign-up; an optional `previous` device replaces its own row
// A device proves itself with its endpoint and auth secret, never by a list.
// Readers can't write signups directly (owner/service-only table), so this validates and saves.
import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.55.0';
import { parsePushRequest, parseDeviceRequest, parseProof } from './validate.ts';
import { ownsDevice, type StoredSub } from '../_shared/pushRules.ts';
import { serverPublicKey } from '../_shared/pushSend.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extra } });

const sha256 = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
    .map((b) => b.toString(16).padStart(2, '0')).join('');

const keyResponse = () => {
  const publicKey = serverPublicKey();
  return publicKey ? json({ publicKey }, 200, { 'Cache-Control': 'public, max-age=300' }) : json({ error: 'Notifications are not available' }, 503);
};

const T = 'topic_newsletter_signups';
type Row = { id: string; push_subscription: StoredSub | null; notification_type: string | null; is_active: boolean };

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method === 'GET') return keyResponse();
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json().catch(() => null);
    if (body?.action === 'key') return keyResponse();

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const ipHash = ip ? (await sha256(ip)).slice(0, 16) : null;
    /** The same limits as a sign-up. Reading back is checked but not counted. */
    const limited = async (endpoint: string, count: boolean): Promise<Response | null> => {
      const endpointHash = await sha256(endpoint);
      const { data: allowed, error: rlError } = await supabase.rpc('check_newsletter_signup_rate_limit', { p_email_hash: endpointHash, p_ip_hash: ipHash });
      if (rlError) { console.error('Rate limit check error:', rlError.code); return json({ error: 'Please try again' }, 500); }
      if (!allowed) return json({ error: 'Too many attempts', rateLimited: true }, 429);
      if (count) await supabase.rpc('record_newsletter_signup_attempt', { p_email_hash: endpointHash, p_ip_hash: ipHash });
      return null;
    };
    const rowsFor = async (topicId: string, endpoint: string): Promise<Row[]> => {
      const { data } = await supabase.from(T).select('id, push_subscription, notification_type, is_active')
        .eq('topic_id', topicId).eq('push_subscription->>endpoint', endpoint);
      return (data ?? []) as Row[];
    };

    if (body?.action === 'status' || body?.action === 'off') {
      const d = parseDeviceRequest(body);
      if ('error' in d) return json({ error: d.error }, 400);
      const stop = await limited(d.proof.endpoint, d.action === 'off');
      if (stop) return stop;
      // Only rows this device proves are its own. Anything else looks the same as nothing.
      const mine = (await rowsFor(d.topicId, d.proof.endpoint)).filter((r) => r.is_active && ownsDevice(r.push_subscription, d.proof));
      if (d.action === 'status') return json({ types: [...new Set(mine.map((r) => r.notification_type).filter(Boolean))] });
      const ids = mine.filter((r) => !d.notificationType || r.notification_type === d.notificationType).map((r) => r.id);
      if (ids.length) {
        const { error } = await supabase.from(T).update({ is_active: false, updated_at: new Date().toISOString() }).in('id', ids);
        if (error) return json({ error: 'Could not save' }, 500);
      }
      return json({ success: true });
    }

    const parsed = parsePushRequest(body);
    if ('error' in parsed) return json({ error: parsed.error }, 400);
    const { topicId, notificationType, subscription } = parsed;
    const previous = parseProof(body?.previous);

    const { data: topic } = await supabase.from('topics').select('id, is_public, is_active').eq('id', topicId).maybeSingle();
    if (!topic || !topic.is_public || !topic.is_active) return json({ error: 'Feed not available' }, 404);

    const stop = await limited(subscription.endpoint, true);
    if (stop) return stop;

    // Same browser + feed + type: refresh the row instead of adding another.
    const current = (await rowsFor(topicId, subscription.endpoint)).filter((r) => r.notification_type === notificationType)
      .sort((a, b) => Number(b.is_active) - Number(a.is_active))[0];
    // The browser's earlier address, proven by its endpoint and auth: its row is replaced, not doubled.
    const old = previous && previous.endpoint !== subscription.endpoint
      ? (await rowsFor(topicId, previous.endpoint)).filter((r) => ownsDevice(r.push_subscription, previous))
      : [];
    const target = current ?? old.find((r) => r.notification_type === notificationType);

    const now = new Date().toISOString();
    const { error } = target
      ? await supabase.from(T).update({ push_subscription: subscription, is_active: true, updated_at: now }).eq('id', target.id)
      : await supabase.from(T).insert({
          topic_id: topicId, push_subscription: subscription, notification_type: notificationType,
          frequency: notificationType, is_active: true, consent_given_at: now, consent_ip_hash: ipHash, signup_source: 'feed',
        });
    // 23505: this device already has an active row for this feed and type.
    if (error && error.code !== '23505') { console.error('Save push subscription error:', error.code); return json({ error: 'Could not save' }, 500); }

    // The earlier address is finished: its other rows move to the new one, or are switched off.
    for (const r of old) {
      if (r.id === target?.id) continue;
      const move = r.notification_type === notificationType ? { error: true }
        : await supabase.from(T).update({ push_subscription: subscription, updated_at: now }).eq('id', r.id);
      if (move.error) await supabase.from(T).update({ is_active: false, updated_at: now }).eq('id', r.id);
    }
    return json({ success: true });
  } catch (e) {
    console.error('save-push-subscription error:', e instanceof Error ? e.message : 'unknown');
    return json({ error: 'Please try again' }, 500);
  }
});
