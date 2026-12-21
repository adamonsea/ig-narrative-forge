import { requireSystemOrAdmin } from '../_shared/auth.ts';
// access: sweep — scheduled whole-system job; names no feed, so it acts on every feed by its own rules.
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { automationGate } from '../_shared/allowance.ts';
import { FEATURES } from '../_shared/parked-features.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface QueueJob {
  id: string;
  article_id: string | null;
  topic_article_id: string | null;
  shared_content_id: string | null;
  slidetype: string;
  status: string;
  attempts: number;
  max_attempts: number;
  created_at: string;
  ai_provider?: string;
  tone?: string;
  writing_style?: string;
  audience_expertise?: string;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Authorize: service_role (cron/internal) or authenticated user (dashboard)
  // System-wide job: scheduled callers (vault job secret / service key) or admins only.
  const _deny = await requireSystemOrAdmin(req, createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), corsHeaders);
  if (_deny) return _deny;

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    
    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing required environment variables');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    
    console.log('🔄 Starting queue processing...');

    // Recover stale processing jobs older than 10 minutes
    const staleCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { error: resetStaleError } = await supabase
      .from('content_generation_queue')
      .update({ status: 'pending', started_at: null, error_message: null })
      .eq('status', 'processing')
      .lt('started_at', staleCutoff)
      .lt('attempts', 3);
    if (resetStaleError) {
      console.warn('⚠️ Failed to reset stale jobs:', resetStaleError);
    } else {
      console.log('🧹 Stale processing jobs older than 10m reset to pending');
    }

    // Stuck stories (merged from auto-recover-stuck-stories' 5-minute job): a story left
    // "processing" for 10+ minutes goes back to draft and is queued again. Runs every 5th minute.
    if (new Date().getUTCMinutes() % 5 === 0) {
      const { data: stuckStories, error: stuckErr } = await supabase
        .from('stories')
        .select('id, article_id, topic_article_id')
        .eq('status', 'processing')
        .lt('updated_at', staleCutoff);
      if (stuckErr) {
        console.warn('⚠️ Stuck-story check failed:', stuckErr);
      } else if (stuckStories && stuckStories.length > 0) {
        const { error: resetErr } = await supabase
          .from('stories')
          .update({ status: 'draft', updated_at: new Date().toISOString() })
          .in('id', stuckStories.map((s: any) => s.id));
        if (!resetErr) {
          let requeued = 0;
          for (const st of stuckStories as any[]) {
            const { error: qErr } = await supabase.from('content_generation_queue')
              .insert({ article_id: st.article_id, topic_article_id: st.topic_article_id, status: 'pending', created_at: new Date().toISOString() });
            if (!qErr) requeued++;
            else if ((qErr as any).code !== '23505') console.error('❌ Error re-queuing stuck story:', qErr);
          }
          console.log(`🩹 Reset ${stuckStories.length} stuck stories, re-queued ${requeued}`);
        } else {
          console.error('❌ Error resetting stuck stories:', resetErr);
        }
      }
    }

    // Get pending jobs from the queue (limit to 5 at a time for better efficiency)
    const { data: pendingJobs, error: queueError } = await supabase
      .from('content_generation_queue')
      .select('*')
      .eq('status', 'pending')
      .lt('attempts', 3) // Don't retry failed jobs too many times
      .order('created_at', { ascending: true })
      .limit(5);

    if (queueError) {
      console.error('Error fetching queue:', queueError);
      throw queueError;
    }

    if (!pendingJobs || pendingJobs.length === 0) {
      console.log('✅ No pending jobs in queue');
      return new Response(JSON.stringify({ 
        success: true, 
        message: 'No pending jobs',
        processed: 0
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`📋 Found ${pendingJobs.length} pending jobs`);

    const results = [];
    
    // Process each job sequentially to avoid conflicts
    for (const job of pendingJobs) {
      const jobType = job.article_id ? 'legacy' : 'multi-tenant';
      const jobIdentifier = job.article_id || job.topic_article_id;
      
      console.log(`🚀 Processing ${jobType} job ${job.id} for article ${jobIdentifier}`);
      
      try {
        // Billing gate: leave the job pending (resumes on its own) when the owner is paused.
        {
          const { data: gt } = job.topic_article_id
            ? await supabase.from('topic_articles').select('topic_id').eq('id', job.topic_article_id).maybeSingle()
            : await supabase.from('articles').select('topic_id').eq('id', job.article_id).maybeSingle();
          if ((await automationGate(supabase, gt?.topic_id, 'rewrite')).skip) {
            console.log(`⏸️ Paused (billing): job ${job.id}`);
            continue;
          }
        }
        // Own guard: an Own article set to "Publish as written" never goes to the writer.
        if (FEATURES.ownContent && job.topic_article_id) {
          const { data: ownTa } = await supabase.from('topic_articles').select('is_own, own_mode').eq('id', job.topic_article_id).maybeSingle();
          if (ownTa?.is_own && ownTa.own_mode === 'as_written') {
            await supabase.from('content_generation_queue')
              .update({ status: 'failed', error_message: 'Own article set to publish as written', completed_at: new Date().toISOString() })
              .eq('id', job.id);
            results.push({ jobId: job.id, success: false, skipped: 'own_as_written' });
            continue;
          }
        }
        // Mark job as processing
        const { error: updateError } = await supabase
          .from('content_generation_queue')
          .update({ 
            status: 'processing',
            started_at: new Date().toISOString(),
            attempts: job.attempts + 1
          })
          .eq('id', job.id);

        if (updateError) {
          console.error(`Failed to update job ${job.id}:`, updateError);
          continue;
        }

        // Skip if a ready or published story already exists for this article
        let existingStory: any = null;
        let skipReason = '';
        
        // Check both legacy and multi-tenant stories
        if (job.article_id) {
          const { data: legacyStory, error: legacyError } = await supabase
            .from('stories')
            .select('id,status')
            .eq('article_id', job.article_id)
            .in('status', ['ready', 'published', 'draft'])
            .maybeSingle();
          if (legacyError) {
            console.warn('⚠️ Error checking existing legacy story:', legacyError);
          } else if (legacyStory && ['ready', 'published'].includes(legacyStory.status)) {
            existingStory = legacyStory;
            skipReason = `legacy story already ${legacyStory.status}`;
          }
        }
        
        if (!existingStory && job.topic_article_id) {
          const { data: multiTenantStory, error: mtError } = await supabase
            .from('stories')
            .select('id,status')
            .eq('topic_article_id', job.topic_article_id)
            .in('status', ['ready', 'published', 'draft'])
            .maybeSingle();
          if (mtError) {
            console.warn('⚠️ Error checking existing multi-tenant story:', mtError);
          } else if (multiTenantStory && ['ready', 'published'].includes(multiTenantStory.status)) {
            existingStory = multiTenantStory;
            skipReason = `multi-tenant story already ${multiTenantStory.status}`;
          }
        }
        
        // Skip if ready or published story exists
        if (existingStory && ['ready', 'published'].includes(existingStory.status)) {
          const { error: skipError } = await supabase
            .from('content_generation_queue')
            .update({
              status: 'completed',
              completed_at: new Date().toISOString(),
              result_data: {
                success: true,
                skipped: true,
                reason: skipReason,
                storyId: existingStory.id
              }
            })
            .eq('id', job.id);
          if (skipError) {
            console.error('❌ Failed to mark job as completed_skipped:', skipError);
          } else {
            console.log(`⏩ Skipped ${jobType} job ${job.id} - ${skipReason} (${existingStory.id})`);
          }
          continue;
        }

        // ── Duplicate-title check: skip if a similar story was published in the last 48h ──
        let articleTitle = '';
        let articleTopicId: string | null = null;

        if (job.topic_article_id) {
          const { data: ta } = await supabase
            .from('topic_articles')
            .select('topic_id, shared_content:shared_article_content(title)')
            .eq('id', job.topic_article_id)
            .single();
          articleTitle = (ta as any)?.shared_content?.title || '';
          articleTopicId = ta?.topic_id || null;
        } else if (job.article_id) {
          const { data: a } = await supabase
            .from('articles')
            .select('title, topic_id')
            .eq('id', job.article_id)
            .single();
          articleTitle = a?.title || '';
          articleTopicId = a?.topic_id || null;
        }

        // A missing title (stored as a placeholder like "Untitled") says nothing about the story, so never treat it as a duplicate.
        const isPlaceholderTitle = /^\s*(untitled|no title|null|undefined)?\s*$/i.test(articleTitle);
        if (articleTitle && !isPlaceholderTitle && articleTopicId) {
          const cutoff48h = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
          // Fetch recent stories scoped to the SAME topic via topic_articles join
          const { data: recentStories } = await supabase
            .from('stories')
            .select('id, title, topic_article:topic_articles!inner(topic_id)')
            .eq('topic_articles.topic_id', articleTopicId)
            .eq('is_published', true)
            .gte('created_at', cutoff48h);

          // Simple word-overlap similarity
          const normalize = (t: string) => {
            const stops = new Set(['a','an','the','and','or','but','in','on','at','to','for','of','with','by','from','is','it','as','be','was','are','has','have','had','this','that','will','can','not','its','been','were','after','before','into','over','than','about','up','out','new','says','said','also','could','would','more']);
            return new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 2 && !stops.has(w)));
          };
          const wordsA = normalize(articleTitle);
          const isDuplicate = (recentStories || []).some(rs => {
            const wordsB = normalize(rs.title || '');
            if (wordsA.size === 0 || wordsB.size === 0) return false;
            let overlap = 0;
            for (const w of wordsA) { if (wordsB.has(w)) overlap++; }
            return (overlap / Math.min(wordsA.size, wordsB.size)) >= 0.7;
          });

          if (isDuplicate) {
            await supabase
              .from('content_generation_queue')
              .update({
                status: 'completed',
                completed_at: new Date().toISOString(),
                result_data: { success: true, skipped: true, reason: 'duplicate_story_recently_published' }
              })
              .eq('id', job.id);
            console.log(`⏩ Skipped ${jobType} job ${job.id} - duplicate story recently published: "${articleTitle}"`);
            results.push({ jobId: job.id, articleId: jobIdentifier, success: true, skipped: true, reason: 'duplicate' });
            continue;
          }
        }

        // Prepare generator body with multi-tenant support
        const generatorBody: any = {
          // A feed sentinel inherits the saved length; existing explicit choices stay intact.
          slideType: job.slidetype || 'feed',
          aiProvider: job.ai_provider || 'deepseek',
          tone: job.tone || undefined,
          writingStyle: job.writing_style || undefined,
          audienceExpertise: job.audience_expertise || undefined,
        };

        // Pass generate_illustration flag from result_data (defaults to true)
        const resultData = job.result_data as any;
        if (resultData && resultData.generate_illustration === false) {
          generatorBody.generateIllustration = false;
        }
        
        // Include all relevant IDs for multi-tenant support
        if (job.article_id) {
          generatorBody.articleId = job.article_id;
        }
        if (job.topic_article_id) {
          generatorBody.topicArticleId = job.topic_article_id;
        }
        if (job.shared_content_id) {
          generatorBody.sharedContentId = job.shared_content_id;
        }
        
        console.log(`🚀 Calling enhanced-content-generator for ${jobType} job with IDs:`, {
          articleId: generatorBody.articleId,
          topicArticleId: generatorBody.topicArticleId,
          sharedContentId: generatorBody.sharedContentId,
          slideType: generatorBody.slideType
        });

        const { data: generationResult, error: generationError } = await supabase.functions.invoke('enhanced-content-generator', {
          body: generatorBody
        });

        if (!generationError && generationResult?.skipped && generationResult?.reason === 'family_safe') {
          await supabase
            .from('content_generation_queue')
            .update({
              status: 'completed',
              completed_at: new Date().toISOString(),
              result_data: { success: true, skipped: true, reason: 'family_safe', detail: generationResult?.message ?? null }
            })
            .eq('id', job.id);
          console.log(`⏩ Skipped ${jobType} job ${job.id} - Family-safe filter`);
          results.push({ jobId: job.id, articleId: jobIdentifier, success: true, skipped: true, reason: 'family_safe' });
          continue;
        }

        if (generationError || !generationResult?.success) {
          throw new Error(generationError?.message || generationResult?.error || 'Content generation failed');
        }

        const storyId = generationResult.storyId || generationResult.story_id;
        
        // Auto-approve high-quality stories ONLY if auto_simplify_enabled is true
        // If auto_simplify is off, the story stays at 'draft' for editorial review
        try {
          // Get the story's quality score, current status, and topic threshold
          const { data: story, error: storyError } = await supabase
            .from('stories')
            .select('quality_score, status, article_id, topic_article_id')
            .eq('id', storyId)
            .single();
          
          if (story && !storyError) {
            // Get topic_id from either legacy or multi-tenant path
            let topicId = null;
            
            if (story.article_id) {
              const { data: article } = await supabase
                .from('articles')
                .select('topic_id')
                .eq('id', story.article_id)
                .single();
              topicId = article?.topic_id;
            } else if (story.topic_article_id) {
              const { data: topicArticle } = await supabase
                .from('topic_articles')
                .select('topic_id')
                .eq('id', story.topic_article_id)
                .single();
              topicId = topicArticle?.topic_id;
            }
            
            // Get topic settings including auto_simplify_enabled
            let autoSimplifyEnabled = false;
            let qualityThreshold = 60;
            
            if (topicId) {
              // Get topic's auto_simplify setting
              const { data: topicData } = await supabase
                .from('topics')
                .select('auto_simplify_enabled')
                .eq('id', topicId)
                .single();
              autoSimplifyEnabled = topicData?.auto_simplify_enabled || false;
              
              // Get automation threshold if we have one
              const { data: automation } = await supabase
                .from('topic_automation_settings')
                .select('quality_threshold')
                .eq('topic_id', topicId)
                .single();
              if (automation?.quality_threshold) {
                qualityThreshold = automation.quality_threshold;
              }
            }
            
            // Only apply auto-approval logic if auto_simplify is enabled
            // If auto_simplify is off, the story was created with 'draft' status
            // and should stay there for editorial review
            // An owner-approved article was already reviewed: never send it back for a second OK.
            const ownerApproved = resultData?.owner_approved === true;
            let finalStatus: string | null = story.status;
            if (autoSimplifyEnabled && ownerApproved) {
              console.log(`👤 Story ${storyId} approved by the owner, keeping status '${story.status}'`);
            } else if (autoSimplifyEnabled) {
              if (story.quality_score && story.quality_score >= qualityThreshold) {
                // Quality is good - keep the status as set by the generator
                // 'ready' for drip-fed topics, 'published' for non-drip-fed
                console.log(`🎯 Story ${storyId} auto-approved - quality score ${story.quality_score} >= threshold ${qualityThreshold}, keeping status '${story.status}'`);
              } else {
                // Quality below threshold - downgrade to 'pending_review' for manual review
                const { error: reviewError } = await supabase
                  .from('stories')
                  .update({ 
                    status: 'pending_review',
                    is_published: false,
                    updated_at: new Date().toISOString()
                  })
                  .eq('id', storyId);
                
                if (!reviewError) {
                  finalStatus = 'pending_review';
                  console.log(`📝 Story ${storyId} needs review - quality score ${story.quality_score || 'unknown'} < threshold ${qualityThreshold}`);
                } else {
                  console.warn('⚠️ Failed to mark story for review:', reviewError);
                }
              }
            } else {
              // Auto-simplify is OFF - story stays at 'draft' for editorial review
              console.log(`📋 Story ${storyId} created with 'draft' status - auto_simplify is disabled, awaiting editorial review`);
            }

            // Queued on a scheduled feed: give it its release time now (next free slot, behind
            // stories already queued) rather than waiting for the hourly scheduler run.
            if (finalStatus === 'ready' && topicId) {
              const { error: schedError } = await supabase.functions.invoke('drip-feed-scheduler', { body: { topic_id: topicId } });
              if (schedError) console.warn('⚠️ Could not slot story into the release queue now:', schedError.message);
              else console.log(`📅 Slotted story ${storyId} into the release queue`);
            }
          }
        } catch (autoApproveError) {
          console.warn('⚠️ Auto-approval check failed:', autoApproveError);
          // Don't fail the job if auto-approval fails
        }
        
        // Mark job as completed with success data
        const { error: completeError } = await supabase
          .from('content_generation_queue')
          .update({
            status: 'completed',
            completed_at: new Date().toISOString(),
            result_data: {
              success: true,
              storyId: storyId,
              slideCount: generationResult.slideCount || generationResult.slides_count,
              sourceType: generationResult.source_type,
              // Kept so the publisher knows the owner chose this one (old items the owner approves still go out).
              ...((job.result_data as any)?.owner_approved === true ? { owner_approved: true } : {})
            }
          })
          .eq('id', job.id);

        if (completeError) {
          console.error(`Failed to mark job ${job.id} as completed:`, completeError);
        }

        const slideCount = generationResult.slideCount || generationResult.slides_count;
        const contentSource = generationResult.content_source || 'unknown';
        const isSnippet = generationResult.is_snippet || false;
        
        console.log(`✅ Successfully processed ${jobType} job ${job.id} - created ${slideCount} slides from ${contentSource} source${isSnippet ? ' (snippet)' : ''}`);
        
        results.push({
          jobId: job.id,
          articleId: jobIdentifier,
          success: true,
          slideCount: slideCount,
          sourceType: jobType,
          contentSource: contentSource,
          isSnippet: isSnippet
        });

      } catch (jobError) {
        console.error(`❌ Error processing ${jobType} job ${job.id}:`, jobError);
        
        // Implement exponential backoff for retries
        const nextAttemptDelay = Math.pow(2, job.attempts) * 60000; // 1min, 2min, 4min, etc.
        const shouldRetry = job.attempts < job.max_attempts;
        
        if (shouldRetry) {
          // Mark for retry with backoff
          const { error: retryError } = await supabase
            .from('content_generation_queue')
            .update({
              status: 'pending',
              error_message: jobError instanceof Error ? jobError.message : String(jobError),
              result_data: {
                success: false,
                error: jobError instanceof Error ? jobError.message : String(jobError),
                retry_scheduled_for: new Date(Date.now() + nextAttemptDelay).toISOString()
              }
            })
            .eq('id', job.id);
            
          if (!retryError) {
            console.log(`🔄 Job ${job.id} scheduled for retry in ${nextAttemptDelay/1000/60} minutes`);
          }
        } else {
          // Return article to pipeline after max attempts instead of marking as failed
          console.log(`♻️ ${jobType} Job ${job.id} failed after ${job.attempts} attempts - returning article to pipeline`);
          
          // Delete the failed job from queue
          const { error: deleteError } = await supabase
            .from('content_generation_queue')
            .delete()
            .eq('id', job.id);
            
          // Reset appropriate article status back to 'new' so it appears in pipeline again
          if (job.article_id) {
            // Legacy article
            const { error: resetArticleError } = await supabase
              .from('articles')
              .update({
                processing_status: 'new',
                updated_at: new Date().toISOString()
              })
              .eq('id', job.article_id);
              
            if (!deleteError && !resetArticleError) {
              console.log(`✅ Successfully returned legacy article ${job.article_id} to pipeline after ${job.attempts} failed attempts`);
            } else {
              console.error(`❌ Failed to return legacy article to pipeline:`, deleteError || resetArticleError);
            }
          } else if (job.topic_article_id) {
            // Multi-tenant article
            const { error: resetArticleError } = await supabase
              .from('topic_articles')
              .update({
                processing_status: 'new',
                updated_at: new Date().toISOString()
              })
              .eq('id', job.topic_article_id);
              
            if (!deleteError && !resetArticleError) {
              console.log(`✅ Successfully returned multi-tenant article ${job.topic_article_id} to pipeline after ${job.attempts} failed attempts`);
            } else {
              console.error(`❌ Failed to return multi-tenant article to pipeline:`, deleteError || resetArticleError);
            }
          }
        }

        results.push({
          jobId: job.id,
          articleId: jobIdentifier,
          success: false,
          error: jobError instanceof Error ? jobError.message : String(jobError),
          sourceType: jobType
        });
      }

      // Small delay between jobs to prevent overload
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    console.log(`🏁 Queue processing complete. Processed ${results.length} jobs.`);

    return new Response(JSON.stringify({
      success: true,
      processed: results.length,
      results: results
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('❌ Queue processor error:', error);
    
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : String(error)
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});