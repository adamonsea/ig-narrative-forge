import { requireSystemOrAdmin } from '../_shared/auth.ts';
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1';
import { storySimilarity, PUBLISH_DUPLICATE_THRESHOLD } from '../_shared/story-similarity.ts';
import { pickDueReleases } from '../_shared/dripSchedule.ts';
import { staleForAutopilot, AUTOPILOT_MAX_AGE_HOURS } from '../_shared/autopilotAge.ts';
import { FEATURES } from '../_shared/parked-features.ts';
import { needsPublishIllustration, PUBLISH_ILLUSTRATION_MODEL } from '../_shared/illustration-gate.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    
    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing required environment variables');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    { const _deny = await requireSystemOrAdmin(req, supabase, corsHeaders); if (_deny) return _deny; }

    console.log('📢 Converting ready stories to published status...');

    // First, fetch topics with drip feed enabled to know which topics should hold stories
    const { data: dripFeedTopics, error: topicsError } = await supabase
      .from('topics')
      .select('id, drip_stories_per_release')
      .eq('drip_feed_enabled', true);

    if (topicsError) {
      console.error('Error fetching drip feed topics:', topicsError);
    }

    const dripFeedTopicIds = new Set((dripFeedTopics || []).map(t => t.id));
    const perReleaseByTopic = new Map((dripFeedTopics || []).map((t: any) => [t.id, t.drip_stories_per_release ?? 2]));
    // Due drip stories per feed; capped to one release's worth per run after the loop.
    const dripDueByTopic = new Map<string, Array<{ id: string; scheduledAt: string }>>();
    console.log(`💧 ${dripFeedTopicIds.size} topics have drip feed enabled`);

    // Fetch ready stories with topic info
    const { data: readyStories, error: fetchError } = await supabase
      .from('stories')
      .select(`
        id, 
        title,
        article_id,
        topic_article_id,
        scheduled_publish_at,
        duplicate_of_story_id,
        duplicate_similarity,
        is_own,
        created_at,
        autopilot_held_at
      `)
      .eq('status', 'ready');

    if (fetchError) {
      console.error('Error fetching ready stories:', fetchError);
      throw new Error(`Failed to fetch stories: ${fetchError.message}`);
    }

    if (!readyStories || readyStories.length === 0) {
      console.log('No ready stories to publish');
      return new Response(
        JSON.stringify({ 
          success: true,
          message: 'No ready stories to publish',
          updatedStories: []
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Build a map of recently published headlines per topic so near-identical
    // reruns of the same event never auto-publish. Genuinely fresh angles keep
    // distinct headlines and stay well below the threshold.
    const since = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const { data: recentPublished } = await supabase
      .from('stories')
      .select('id, title, topic_article_id')
      .eq('status', 'published')
      .gte('created_at', since)
      .not('topic_article_id', 'is', null);

    const recentTaIds = Array.from(
      new Set((recentPublished || []).map((s) => s.topic_article_id).filter(Boolean))
    ) as string[];

    const { data: recentTas } = recentTaIds.length
      ? await supabase.from('topic_articles').select('id, topic_id').in('id', recentTaIds)
      : { data: [] };

    const taTopicMap = new Map((recentTas || []).map((ta) => [ta.id, ta.topic_id]));
    const recentTitlesByTopic = new Map<string, Array<{ id: string | null; title: string }>>();
    (recentPublished || []).forEach((s) => {
      const tid = s.topic_article_id ? taTopicMap.get(s.topic_article_id) : null;
      if (!tid) return;
      const list = recentTitlesByTopic.get(tid) || [];
      list.push({ id: s.id, title: s.title });
      recentTitlesByTopic.set(tid, list);
    });

    // Check publication dates and drip feed status for each story
    const storiesToPublish: string[] = [];
    const futureStories: Array<{id: string; title: string; date: string; reason: string}> = [];
    const dripQueuedStories: Array<{id: string; title: string; scheduled_at: string | null; reason: string}> = [];
    const staleHeldStories: Array<{id: string; title: string}> = [];
    const duplicateHeldStories: Array<{id: string; title: string; matched: string; score: number}> = [];

    for (const story of readyStories) {
      // Get the topic ID for this story
      let topicId: string | null = null;
      let sourceDate: string | null = null;
      let arrival: string | null = null;
      
      if (story.topic_article_id) {
        const { data: topicArticle } = await supabase
          .from('topic_articles')
          .select('topic_id, shared_content_id, created_at')
          .eq('id', story.topic_article_id)
          .single();
        
        topicId = topicArticle?.topic_id || null;
        arrival = (topicArticle as any)?.created_at ?? null;
        
        // Check for future article date
        if (topicArticle?.shared_content_id) {
          const { data: content } = await supabase
            .from('shared_article_content')
            .select('published_at')
            .eq('id', topicArticle.shared_content_id)
            .single();
          
          if (content?.published_at) {
            sourceDate = content.published_at;
            const pubDate = new Date(content.published_at);
            if (pubDate > new Date()) {
              futureStories.push({ id: story.id, title: story.title, date: content.published_at, reason: 'future_article_date' });
              continue;
            }
          }
        }

        // OLD NEWS: an item that was already past the age limit when it was written never goes out on its
        // own. It moves to drafts once, for the owner to publish or archive. What the owner approved,
        // wrote or publishes by hand is never held (own pieces, an owner-approved write, or already held once).
        const wasStale = staleForAutopilot({ sourceDate, arrival, at: Date.parse((story as any).created_at) || Date.now() });
        if (wasStale && !(story as any).autopilot_held_at && !story.is_own) {
          const { data: job } = await supabase.from('content_generation_queue').select('result_data')
            .eq('topic_article_id', story.topic_article_id).order('created_at', { ascending: false }).limit(1).maybeSingle();
          if ((job?.result_data as any)?.owner_approved !== true) {
            const { error: staleError } = await supabase.from('stories')
              .update({ status: 'draft', is_published: false, scheduled_publish_at: null, drip_queued_at: null, autopilot_held_at: new Date().toISOString() })
              .eq('id', story.id);
            if (staleError) console.error(`Failed to hold old story ${story.id}:`, staleError);
            staleHeldStories.push({ id: story.id, title: story.title });
            console.log(`🕰️ Holding "${story.title}": over ${AUTOPILOT_MAX_AGE_HOURS}h old when written, moved to drafts for the owner`);
            continue;
          }
        }
      } else if (story.article_id) {
        // Legacy article path
        const { data: article } = await supabase
          .from('articles')
          .select('published_at, topic_id')
          .eq('id', story.article_id)
          .single();
        
        topicId = article?.topic_id || null;
        
        if (article?.published_at) {
          const pubDate = new Date(article.published_at);
          if (pubDate > new Date()) {
            futureStories.push({ id: story.id, title: story.title, date: article.published_at, reason: 'future_article_date' });
            continue;
          }
        }
      }

      // DRIP FEED CHECK: If topic has drip feed enabled
      const isDripFeedTopic = topicId && dripFeedTopicIds.has(topicId);
      let dripDue = false;
      
      if (isDripFeedTopic) {
        // If story has scheduled_publish_at, check if it's in the future
        if (story.scheduled_publish_at) {
          const scheduledTime = new Date(story.scheduled_publish_at);
          if (scheduledTime > new Date()) {
            dripQueuedStories.push({ 
              id: story.id, 
              title: story.title, 
              scheduled_at: story.scheduled_publish_at,
              reason: 'scheduled_for_future'
            });
            console.log(`⏰ Drip feed: Holding "${story.title}" until ${story.scheduled_publish_at}`);
            continue;
          }
          dripDue = true; // release time reached
        } else {
          // NO scheduled_publish_at but drip feed is enabled - HOLD the story
          // Scheduler hasn't assigned a time yet, don't publish prematurely
          dripQueuedStories.push({ 
            id: story.id, 
            title: story.title, 
            scheduled_at: null,
            reason: 'awaiting_drip_schedule'
          });
          console.log(`⏳ Drip feed: Holding "${story.title}" - awaiting scheduler to assign time`);
          continue;
        }
      }

      // DUPLICATE CHECK: hold near-identical retellings of an event already live.
      // Stories already reviewed once (duplicate_of_story_id set) skip this check.
      // Own guard: the owner's own piece is never held as a repeat of a news story.
      if (topicId && !story.duplicate_of_story_id && !(FEATURES.ownContent && story.is_own)) {
        const recentTitles = recentTitlesByTopic.get(topicId) || [];
        let match: { id: string | null; title: string; score: number } | null = null;
        for (const recent of recentTitles) {
          const { score } = storySimilarity(story.title, recent.title);
          if (score >= PUBLISH_DUPLICATE_THRESHOLD && (!match || score > match.score)) {
            match = { id: recent.id, title: recent.title, score };
          }
        }
        if (match) {
          // Move the story back to drafts and record what it matched, so the
          // owner can review it in the pipeline instead of it being silently
          // re-held on every run.
          const { error: holdError } = await supabase
            .from('stories')
            .update({
              status: 'draft',
              duplicate_of_story_id: match.id,
              duplicate_similarity: match.score
            })
            .eq('id', story.id);
          if (holdError) {
            console.error(`Failed to mark held duplicate ${story.id}:`, holdError);
          }
          duplicateHeldStories.push({ id: story.id, title: story.title, matched: match.title, score: match.score });
          console.log(`🚫 Holding possible duplicate "${story.title}" ≈ "${match.title}" (${match.score.toFixed(2)}) — moved to drafts for review`);
          continue;
        }
        // Guard against twins inside this same batch
        recentTitles.push({ id: story.id, title: story.title });
        recentTitlesByTopic.set(topicId, recentTitles);
      }

      if (dripDue && topicId) {
        const list = dripDueByTopic.get(topicId) || [];
        list.push({ id: story.id, scheduledAt: story.scheduled_publish_at! });
        dripDueByTopic.set(topicId, list);
        continue;
      }
      storiesToPublish.push(story.id);
    }

    // A missed run never releases a backlog at once: at most one release's worth per feed.
    for (const [tid, due] of dripDueByTopic) {
      const pick = pickDueReleases(due, perReleaseByTopic.get(tid) ?? 2);
      storiesToPublish.push(...pick.map((d) => d.id));
      const held = due.length - pick.length;
      if (held > 0) console.log(`💧 Drip feed ${tid}: ${held} due stories held for the next run`);
    }

    if (duplicateHeldStories.length > 0) {
      console.warn(`🚫 Held ${duplicateHeldStories.length} possible duplicates for review`);
    }

    if (futureStories.length > 0) {
      console.warn('⚠️ Skipping future-dated stories:', futureStories);
    }

    if (dripQueuedStories.length > 0) {
      const scheduledCount = dripQueuedStories.filter(s => s.reason === 'scheduled_for_future').length;
      const awaitingCount = dripQueuedStories.filter(s => s.reason === 'awaiting_drip_schedule').length;
      console.log(`💧 Drip feed: ${scheduledCount} stories scheduled, ${awaitingCount} awaiting scheduler`);
    }

    if (storiesToPublish.length === 0) {
      return new Response(
        JSON.stringify({ 
          success: true,
          message: 'No stories to publish (all have future dates or are drip queued)',
          skippedStories: futureStories,
          dripQueuedStories: dripQueuedStories
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Update only stories that passed all checks
    const { data: updatedStories, error: updateError } = await supabase
      .from('stories')
      .update({
        status: 'published',
        is_published: true
      })
      .in('id', storiesToPublish)
      .select('id, title, status, is_published, cover_illustration_url, skip_auto_illustration');

    if (updateError) {
      console.error('Error updating ready stories:', updateError);
      throw new Error(`Failed to update stories: ${updateError.message}`);
    }

    const updatedCount = updatedStories?.length || 0;
    console.log(`✅ Successfully published ${updatedCount} ready stories`);

    // Pictures are paid for only once a story is live: draw them now for any that have none.
    const needPictures = (updatedStories || []).filter((s: any) => needsPublishIllustration(s));
    if (needPictures.length > 0) {
      console.log(`🎨 Drawing pictures for ${needPictures.length} newly published stories`);
      const drawAll = Promise.allSettled(needPictures.map((s: any) =>
        fetch(`${supabaseUrl}/functions/v1/story-illustrator`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${supabaseKey}` },
          body: JSON.stringify({ storyId: s.id, model: PUBLISH_ILLUSTRATION_MODEL, isAutomated: true }),
        }).then(async (r) => { if (!r.ok) console.error('Picture on publish failed:', s.id, r.status, await r.text()); })
      ));
      // Don't hold the publish response for image generation.
      const runtime = (globalThis as any).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(drawAll); else await drawAll;
    }
    
    if (dripQueuedStories.length > 0) {
      console.log(`💧 ${dripQueuedStories.length} stories remain in drip queue`);
    }

    // Log to database for persistent tracking
    await supabase.from('system_logs').insert({
      level: 'info',
      message: 'publish-ready-stories completed',
      context: {
        published_count: updatedCount,
        drip_queued_count: dripQueuedStories.length,
        future_skipped_count: futureStories.length,
        published_stories: updatedStories?.map(s => ({ id: s.id, title: s.title })) || [],
        drip_queued: dripQueuedStories,
        duplicate_held_count: duplicateHeldStories.length,
        duplicate_held: duplicateHeldStories,
        timestamp: new Date().toISOString()
      },
      function_name: 'publish-ready-stories'
    });

    return new Response(
      JSON.stringify({ 
        success: true,
        message: `Published ${updatedCount} ready stories${futureStories.length > 0 ? `, skipped ${futureStories.length} future-dated stories` : ''}${dripQueuedStories.length > 0 ? `, ${dripQueuedStories.length} in drip queue` : ''}${duplicateHeldStories.length > 0 ? `, ${duplicateHeldStories.length} held as possible duplicates` : ''}`,
        updatedStories: updatedStories?.map(s => ({ id: s.id, title: s.title })) || [],
        skippedStories: futureStories.length > 0 ? futureStories : undefined,
        dripQueuedStories: dripQueuedStories.length > 0 ? dripQueuedStories : undefined,
        duplicateHeldStories: duplicateHeldStories.length > 0 ? duplicateHeldStories : undefined
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in publish-ready-stories function:', error);
    return new Response(
      JSON.stringify({ 
        success: false,
        error: error instanceof Error ? error.message : String(error) 
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
