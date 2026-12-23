// Sends a story notification to a feed's "instant" devices, or one test push to one device its
// manager proves they hold. Daily and weekly go only from automated-roundup-notifier; the
// sentiment type is parked and cannot send. Rules: _shared/pushRules.ts.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.55.0";
import { getUser, userOwnsTopic, isServiceRole, unauthorized, forbidden } from '../_shared/auth.ts';
import { SITE_URL } from "../_shared/brandConfig.ts";
import { PUSH, buildPayload, feedIconUrl, ownsDevice, pushText } from '../_shared/pushRules.ts';
import { loadDevices, sendPush, type SignupRow } from '../_shared/pushSend.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const BASE_URL = Deno.env.get('PUBLIC_SITE_URL') || SITE_URL;

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const b = (await req.json().catch(() => ({}))) as Record<string, any>;
    const topicId = typeof b.topicId === 'string' ? b.topicId : '';
    const type = b.notificationType ?? 'story';

    // Authorization: internal (service role) callers, otherwise the feed's manager.
    if (!isServiceRole(req)) {
      const user = await getUser(req);
      if (!user) return unauthorized(corsHeaders);
      if (!topicId || !(await userOwnsTopic(supabase, user.id, topicId))) return forbidden(corsHeaders);
    }
    if (type !== 'story' && type !== 'test') return json({ success: false, sent: 0, error: 'This type is not sent from here' }, 400);

    const { data: topic } = await supabase.from('topics').select('name, slug').eq('id', topicId).single();
    if (!topic) return json({ success: false, error: 'Feed not found' }, 404);
    const icon = feedIconUrl(BASE_URL, topic.slug);

    let rows: SignupRow[] = [];
    let body = '';
    let url = `${BASE_URL}/@${topic.slug}`;
    if (type === 'test') {
      // Goes only to the one device the manager proves they hold; never touches the once-only record.
      const endpoint = b.device?.endpoint, auth = b.device?.auth;
      if (typeof endpoint !== 'string' || typeof auth !== 'string') return json({ success: false, error: 'Device needed' }, 400);
      const { data } = await supabase.from('topic_newsletter_signups').select('id, push_subscription')
        .eq('topic_id', topicId).eq('is_active', true).eq('push_subscription->>endpoint', endpoint);
      rows = ((data ?? []) as SignupRow[]).filter((r) => ownsDevice(r.push_subscription, { endpoint, auth })).slice(0, 1);
      if (!rows.length) return json({ success: false, error: 'Device not found' }, 404);
      body = 'Test notification';
    } else {
      const storyId = typeof b.storyId === 'string' ? b.storyId : '';
      const { data: story } = await supabase.from('stories')
        .select('title, topic_article:topic_article_id!inner(topic_id)')
        .eq('id', storyId).eq('topic_article.topic_id', topicId).single();
      if (!story) return json({ success: false, error: 'Story not found' }, 404);
      body = pushText(story.title, 1);
      url = `${BASE_URL}/feed/${topic.slug}/story/${storyId}`;
      rows = await loadDevices(supabase, topicId, 'instant');
      if (!rows.length) return json({ success: true, message: 'No active push subscriptions found', sent: 0, total: 0 });
    }

    const r = await sendPush(supabase, rows, buildPayload({ feedName: topic.name, body, url, icon, nowMs: Date.now() }), PUSH.ttl[type as 'story' | 'test']);

    await supabase.from('system_logs').insert({
      level: r.delivered > 0 ? 'info' : 'warning',
      message: `${type} notifications: ${r.delivered} sent, ${r.failed} failed, ${r.gone} gone`,
      context: { topic_id: topicId, notification_type: type, devices: r.devices, delivered: r.delivered, failed: r.failed, gone: r.gone, statuses: r.statuses, stopped: r.stopped },
      function_name: 'send-story-notification',
    });
    return json({ success: true, sent: r.delivered, failed: r.failed, gone: r.gone, total: r.devices, statuses: r.statuses });
  } catch (error) {
    console.error('Error sending notifications:', error instanceof Error ? error.message : 'unknown');
    return json({ success: false, error: 'Could not send' }, 500);
  }
});
