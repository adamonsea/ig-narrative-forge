import { requireSystemOrAdmin } from '../_shared/auth.ts';
// access: sweep — scheduled whole-system job; names no feed, so it acts on every feed by its own rules.
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { FEATURES } from '../_shared/parked-features.ts';
import { SITE_URL } from '../_shared/brandConfig.ts';
import { PUSH, buildPayload, claimOutcome, feedIconUrl, leadHeadline, pickRoundup, pushText, roundupUrl, type RoundupRow, type RoundupType } from '../_shared/pushRules.ts';
import { loadDevices, sendPush } from '../_shared/pushSend.ts';
import { emailFailureLog } from '../_shared/emailSendRules.ts';

// The function's own words for a refused send, where it gave any.
// deno-lint-ignore no-explicit-any
async function invokeReason(err: any): Promise<string> {
  try { const body = await err?.context?.json?.(); if (body?.error) return String(body.error); } catch { /* fall through */ }
  return err?.message || String(err);
}


const BASE_URL = Deno.env.get('PUBLIC_SITE_URL') || SITE_URL;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // System job: scheduled callers (vault job secret / service key) or admins only.
  { const _deny = await requireSystemOrAdmin(req, createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), corsHeaders); if (_deny) return _deny; }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const { notification_type } = await req.json(); // 'daily' or 'weekly'
    
    console.log(`📬 Sending ${notification_type} notifications to all topics`);

    // Get all active topics
    const { data: topics, error: topicsError } = await supabase
      .from('topics')
      .select('id, name, slug, created_by, email_subscriptions_enabled, weekly_email_enabled')
      .eq('is_active', true)
      .eq('is_archived', false);

    if (topicsError || !topics) {
      throw new Error(`Failed to fetch topics: ${topicsError?.message}`);
    }

    const results = [];
    const today = new Date().toISOString().split('T')[0];
    const weekStart = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    // deno-lint-ignore no-explicit-any
    const reportEmail = async (topic: { id: string; name: string }, result: any, segment?: string) => {
      const row = emailFailureLog(topic, notification_type, result, segment);
      if (!row) return;
      console.error(`❌ ${notification_type} email failed for ${topic.name}: ${row.context.reason}`);
      const { error } = await supabase.from('system_logs').insert(row);
      if (error) console.error('Could not record the failed email send:', error.message);
    };

    for (const topic of topics) {
      const topicResults: any = {
        topic: topic.name,
        push: { success: false },
        email: { success: false }
      };
      const { data: hasPro } = await supabase.rpc('has_pro_access', { p_user_id: topic.created_by });
      if (!hasPro) {
        topicResults.email.error = 'Pro inactive';
        topicResults.push.error = 'Pro inactive';
        results.push(topicResults);
        continue;
      }

      // === PUSH NOTIFICATIONS ===
      // The only sender of daily and weekly pushes. The roundup comes from topic_roundups, never
      // from a calculated date, and is claimed in push_sends before sending so it can't go twice.
      try {
        if (notification_type !== 'daily' && notification_type !== 'weekly') throw new Error('Unknown type');
        const { data: recent } = await supabase.from('topic_roundups')
          .select('id, roundup_type, period_start, created_at, is_published, story_ids, slide_data')
          .eq('topic_id', topic.id).eq('roundup_type', notification_type)
          .order('created_at', { ascending: false }).limit(3);
        const roundup = pickRoundup((recent ?? []) as RoundupRow[], notification_type, Date.now());
        const devices = roundup ? await loadDevices(supabase, topic.id, notification_type) : [];
        if (!roundup) topicResults.push = { success: true, sent: 0, skipped: 'no roundup' };
        else if (!devices.length) topicResults.push = { success: true, sent: 0, skipped: 'no devices' };
        else {
          const key = { topic_id: topic.id, notification_type, roundup_id: roundup.id };
          const { error: claimError } = await supabase.from('push_sends').insert(key);
          const claim = claimOutcome(claimError?.code);
          if (claim !== 'claimed') topicResults.push = claim === 'already' ? { success: true, sent: 0, skipped: 'already sent' } : { success: false, error: 'claim failed' };
          else {
            let headline = leadHeadline(roundup.slide_data);
            if (!headline) {
              const { data: lead } = await supabase.from('stories').select('title').eq('id', roundup.story_ids![0]).maybeSingle();
              headline = lead?.title ?? '';
            }
            const r = await sendPush(supabase, devices, buildPayload({
              feedName: topic.name,
              body: pushText(headline, roundup.story_ids!.length),
              url: roundupUrl(BASE_URL, topic.slug, notification_type, roundup.period_start),
              icon: feedIconUrl(BASE_URL, topic.slug),
              nowMs: Date.now(),
            }), PUSH.ttl[notification_type as RoundupType]);
            await supabase.from('push_sends').update({
              devices: r.devices, delivered: r.delivered, gone: r.gone, failed: r.failed,
              statuses: r.statuses, stopped: r.stopped, finished_at: new Date().toISOString(),
            }).match(key);
            topicResults.push = { success: r.delivered > 0, sent: r.delivered, failed: r.failed, gone: r.gone, statuses: r.statuses };
          }
        }
      } catch (error) {
        console.error(`Push notification failed for ${topic.name}:`, error instanceof Error ? error.message : 'unknown');
        topicResults.push = { success: false, error: 'push failed' };
      }

      // === EMAIL NEWSLETTERS ===
      try {
        if (!topic.email_subscriptions_enabled) throw new Error('Email disabled');
        if (notification_type === 'weekly' && (topic as any).weekly_email_enabled === false) throw new Error('Weekly roundup email switched off');
        const emailBody: any = {
          topicId: topic.id,
          notificationType: notification_type
        };

        if (notification_type === 'daily') {
          emailBody.roundupDate = today;
        } else if (notification_type === 'weekly') {
          emailBody.weekStart = weekStart;
        }

        console.log(`📧 Sending email newsletter for ${topic.name}`);
        
        const emailResponse = await supabase.functions.invoke('send-email-newsletter', { body: emailBody });
        
        if (emailResponse.error) {
          topicResults.email = { success: false, error: await invokeReason(emailResponse.error) };
        } else {
          topicResults.email = { success: true, ...emailResponse.data };
        }
      } catch (error) {
        topicResults.email = { success: false, error: error instanceof Error ? error.message : String(error) };
      }
      // No silent failures: a failed send is logged at error level (feed, type, reason; never an address).
      await reportEmail(topic, topicResults.email);

      // === SEGMENTED SENDS ===
      // The default send above deliberately excludes subscribers matched by an
      // active segment, so each active segment must be sent its own version —
      // otherwise those readers receive nothing at all.
      // Parked feature (docs/parked-features.md): no segment sends while off.
      if (FEATURES.emailSegments) try {
        const { data: segments, error: segmentsError } = await supabase
          .from('email_segments')
          .select('id, name')
          .eq('topic_id', topic.id)
          .eq('is_active', true);

        if (segmentsError) {
          console.error(`Error loading segments for ${topic.name}:`, segmentsError);
        } else if (segments && segments.length > 0) {
          topicResults.segments = [];
          for (const seg of segments) {
            const segBody: any = {
              topicId: topic.id,
              notificationType: notification_type,
              segmentId: seg.id
            };
            if (notification_type === 'daily') segBody.roundupDate = today;
            else if (notification_type === 'weekly') segBody.weekStart = weekStart;

            console.log(`📧 Sending segment "${seg.name}" email for ${topic.name}`);
            const segResponse = await supabase.functions.invoke('send-email-newsletter', { body: segBody });

            const segResult = segResponse.error
              ? { success: false, error: await invokeReason(segResponse.error) }
              : { success: true, ...segResponse.data };
            topicResults.segments.push({ segment: seg.name, ...segResult });
            await reportEmail(topic, segResult, seg.name);
          }
        }
      } catch (error) {
        console.error(`Segment newsletters failed for ${topic.name}:`, error);
      }

      results.push(topicResults);
    }

    const pushSuccessCount = results.filter(r => r.push.success).length;
    const emailSuccessCount = results.filter(r => r.email.success).length;

    console.log(`✅ Notifications complete: Push ${pushSuccessCount}/${topics.length}, Email ${emailSuccessCount}/${topics.length}`);

    // Log summary
    await supabase
      .from('system_logs')
      .insert({
        level: 'info',
        message: `Automated ${notification_type} notifications sent`,
        context: {
          notification_type,
          topics_count: topics.length,
          push_success: pushSuccessCount,
          email_success: emailSuccessCount,
          results: results.slice(0, 10) // Only log first 10 for brevity
        },
        function_name: 'automated-roundup-notifier'
      });

    return new Response(JSON.stringify({
      success: true,
      notification_type,
      topics_processed: topics.length,
      push_success: pushSuccessCount,
      email_success: emailSuccessCount,
      results
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('💥 Notification dispatch error:', error);
    
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : String(error)
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
