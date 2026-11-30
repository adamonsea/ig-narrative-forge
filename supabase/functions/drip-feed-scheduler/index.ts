import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { automationGate } from '../_shared/allowance.ts';
import { normaliseDripSettings, planDripReleases } from '../_shared/dripSchedule.ts';
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1';
import { requireTopicManager, requireSystemOrAdmin, topicIdForStory, isServiceRole, getUser, unauthorized } from '../_shared/auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface DripFeedTopic {
  id: string;
  name: string;
  drip_feed_enabled: boolean;
  drip_release_interval_hours: number;
  drip_stories_per_release: number;
  drip_start_hour: number;
  drip_end_hour: number;
}

interface ReadyStory {
  id: string;
  title: string;
  scheduled_publish_at: string | null;
  drip_queued_at: string | null;
  topic_article_id: string | null;
  article_id: string | null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Authorize: service_role (cron/internal) or authenticated user (dashboard)
  const authHeader = req.headers.get('Authorization');
  const token = authHeader?.replace('Bearer ', '');
  let jwtRole: string | null = null;
  try {
    const payload = token ? JSON.parse(atob(token.split('.')[1])) : null;
    jwtRole = payload?.role;
  } catch {}
  // Internal calls (queue-processor) send the service key itself, which may not be a JWT.
  if (token && token === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) jwtRole = 'service_role';
  if (jwtRole !== 'service_role' && jwtRole !== 'authenticated') {
    return new Response(
      JSON.stringify({ error: 'Unauthorized' }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const startTime = Date.now();
  const logs: string[] = [];
  const log = (msg: string) => {
    const entry = `[${new Date().toISOString()}] ${msg}`;
    logs.push(entry);
    console.log(entry);
  };

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    
    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing required environment variables');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    
    // Parse request body for optional topic_id filter
    let targetTopicId: string | null = null;
    let emergencyPublishAll = false;
    try {
      const body = await req.json();
      targetTopicId = body.topic_id || null;
      emergencyPublishAll = body.emergency_publish_all === true;
    } catch {
      // No body or invalid JSON - that's fine
    }

    // Scheduled runs send no feed; a request naming a feed (or forcing publish) must come from its owner.
    if ((targetTopicId || emergencyPublishAll) && !isServiceRole(req)) {
      const _deny = await requireTopicManager(req, supabase, targetTopicId, corsHeaders); if (_deny) return _deny;
    }
    log('🕐 Drip Feed Scheduler starting...');

    // Emergency publish all - bypass drip feed for a topic
    if (emergencyPublishAll && targetTopicId) {
      log(`🚨 EMERGENCY: Publishing all ready stories for topic ${targetTopicId}`);
      
      // Get all ready stories for this topic with scheduled times
      const { data: emergencyStories, error: emergencyError } = await supabase
        .from('stories')
        .select('id, title, topic_article_id')
        .eq('status', 'ready')
        .not('scheduled_publish_at', 'is', null);

      if (emergencyError) {
        throw new Error(`Failed to fetch emergency stories: ${emergencyError.message}`);
      }

      // Filter to only stories from this topic
      const topicStoryIds: string[] = [];
      for (const story of emergencyStories || []) {
        if (story.topic_article_id) {
          const { data: ta } = await supabase
            .from('topic_articles')
            .select('topic_id')
            .eq('id', story.topic_article_id)
            .single();
          
          if (ta?.topic_id === targetTopicId) {
            topicStoryIds.push(story.id);
          }
        }
      }

      if (topicStoryIds.length > 0) {
        // Clear scheduled_publish_at to allow immediate publishing
        const { error: clearError } = await supabase
          .from('stories')
          .update({ scheduled_publish_at: null })
          .in('id', topicStoryIds);

        if (clearError) {
          throw new Error(`Failed to clear scheduled times: ${clearError.message}`);
        }

        log(`✅ Cleared scheduled times for ${topicStoryIds.length} stories - they will publish immediately`);
      }

      // Log the emergency action
      await supabase.from('system_logs').insert({
        level: 'warn',
        function_name: 'drip-feed-scheduler',
        message: `Emergency publish all triggered for topic`,
        context: { 
          topic_id: targetTopicId, 
          stories_released: topicStoryIds.length,
          triggered_at: new Date().toISOString()
        }
      });

      return new Response(
        JSON.stringify({
          success: true,
          emergency: true,
          stories_released: topicStoryIds.length,
          message: `Released ${topicStoryIds.length} stories for immediate publishing`
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get topics with drip feed enabled
    const topicQuery = supabase
      .from('topics')
      .select('id, name, drip_feed_enabled, drip_release_interval_hours, drip_stories_per_release, drip_start_hour, drip_end_hour')
      .eq('drip_feed_enabled', true)
      .eq('is_active', true);

    if (targetTopicId) {
      topicQuery.eq('id', targetTopicId);
    }

    const { data: topics, error: topicsError } = await topicQuery;

    if (topicsError) {
      throw new Error(`Failed to fetch topics: ${topicsError.message}`);
    }

    if (!topics || topics.length === 0) {
      log('No topics with drip feed enabled');
      return new Response(
        JSON.stringify({ success: true, message: 'No drip feed topics found', logs }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    log(`Found ${topics.length} topic(s) with drip feed enabled`);

    const now = new Date();
    const currentHour = now.getUTCHours();
    const results: Array<{ topic: string; scheduled: number; skipped: string; next_slot?: string }> = [];

    for (const topic of topics as DripFeedTopic[]) {
      log(`\n📰 Processing topic: ${topic.name}`);
      // Billing gate: skip (never fail) when the owner is paused; shadow mode only logs.
      if ((await automationGate(supabase, topic.id, 'publish')).skip) {
        results.push({ topic: topic.name, scheduled: 0, skipped: 'paused (billing)' });
        continue;
      }
      
      const settings = normaliseDripSettings({
        intervalHours: topic.drip_release_interval_hours,
        perRelease: topic.drip_stories_per_release,
        startHour: topic.drip_start_hour,
        endHour: topic.drip_end_hour,
      });

      // Every ready story of THIS feed (slotted or not): the plan is rebuilt from all of them,
      // so settings changes, races between runs and overfilled slots all correct themselves.
      const { data: readyStories, error: storiesError } = await supabase
        .from('stories')
        .select('id, title, scheduled_publish_at, drip_queued_at, created_at, topic_article_id, article_id')
        .eq('status', 'ready');

      if (storiesError) {
        log(`❌ Error fetching stories: ${storiesError.message}`);
        results.push({ topic: topic.name, scheduled: 0, skipped: 'fetch_error' });
        continue;
      }

      const taIds = [...new Set((readyStories || []).map((s: any) => s.topic_article_id).filter(Boolean))];
      const artIds = [...new Set((readyStories || []).filter((s: any) => !s.topic_article_id).map((s: any) => s.article_id).filter(Boolean))];
      const owner = new Map<string, string>();
      for (let i = 0; i < taIds.length; i += 200) {
        const { data } = await supabase.from('topic_articles').select('id, topic_id').in('id', taIds.slice(i, i + 200));
        for (const r of data || []) owner.set(`ta:${r.id}`, r.topic_id);
      }
      for (let i = 0; i < artIds.length; i += 200) {
        const { data } = await supabase.from('articles').select('id, topic_id').in('id', artIds.slice(i, i + 200));
        for (const r of data || []) owner.set(`a:${r.id}`, r.topic_id);
      }
      const topicStories = (readyStories || []).filter((s: any) =>
        (s.topic_article_id ? owner.get(`ta:${s.topic_article_id}`) : owner.get(`a:${s.article_id}`)) === topic.id
      );

      const plan = planDripReleases(
        topicStories.map((s: any) => ({ id: s.id, scheduledAt: s.scheduled_publish_at, createdAt: s.created_at })),
        now.getTime(),
        settings,
      );

      if (plan.size === 0) {
        log(`Nothing to (re)schedule for ${topic.name}`);
        results.push({ topic: topic.name, scheduled: 0, skipped: topicStories.length ? 'already_planned' : 'no_stories' });
        continue;
      }

      let scheduledCount = 0;
      let firstSlot: string | undefined;
      for (const story of topicStories as any[]) {
        const at = plan.get(story.id);
        if (!at) continue;
        const { error: updateError } = await supabase
          .from('stories')
          .update({ scheduled_publish_at: at, drip_queued_at: story.drip_queued_at ?? now.toISOString() })
          .eq('id', story.id)
          .eq('status', 'ready');
        if (updateError) {
          log(`❌ Failed to schedule story ${story.id}: ${updateError.message}`);
          continue;
        }
        await supabase.rpc('log_drip_feed_event', {
          p_topic_id: topic.id,
          p_event_type: story.scheduled_publish_at ? 'story_rescheduled' : 'story_scheduled',
          p_story_id: story.id,
          p_details: { title: story.title, scheduled_for: at, previous: story.scheduled_publish_at },
        });
        if (!firstSlot || at < firstSlot) firstSlot = at;
        scheduledCount++;
      }

      results.push({ topic: topic.name, scheduled: scheduledCount, skipped: '', next_slot: firstSlot });
      log(`✅ Scheduled ${scheduledCount} stories for ${topic.name}`);
    }

    // Calculate totals for summary
    const totalScheduled = results.reduce((sum, r) => sum + r.scheduled, 0);
    const topicsProcessed = results.filter(r => r.scheduled > 0).length;
    const topicsSkipped = results.filter(r => r.skipped).length;

    // Log detailed summary to system_logs
    await supabase.from('system_logs').insert({
      level: 'info',
      function_name: 'drip-feed-scheduler',
      message: `Drip feed scheduler completed: ${totalScheduled} stories scheduled across ${topicsProcessed} topics`,
      context: { 
        results,
        summary: {
          total_stories_scheduled: totalScheduled,
          topics_processed: topicsProcessed,
          topics_skipped: topicsSkipped,
          trigger_source: targetTopicId ? 'story_ready_trigger' : 'cron_job'
        },
        duration_ms: Date.now() - startTime,
        current_hour_utc: currentHour,
        run_timestamp: new Date().toISOString()
      }
    });

    log(`\n📊 Summary: ${totalScheduled} stories scheduled, ${topicsProcessed} topics processed, ${topicsSkipped} skipped`);

    log(`\n✅ Drip Feed Scheduler completed in ${Date.now() - startTime}ms`);

    return new Response(
      JSON.stringify({
        success: true,
        results,
        duration_ms: Date.now() - startTime,
        logs
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    log(`❌ Fatal error: ${errorMessage}`);
    
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: errorMessage,
        logs 
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
