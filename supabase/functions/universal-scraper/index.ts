import { handleTopicGather } from '../_shared/topicGather.ts';
import { isPublicHttpUrl } from '../_shared/safeUrl.ts';
import { requireFeedCaller, isSystemCaller } from '../_shared/auth.ts';
import { serve } from 'https://deno.land/std@0.192.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { EnhancedScrapingStrategies } from '../_shared/enhanced-scraping-strategies.ts';
import { FastTrackScraper } from '../_shared/fast-track-scraper.ts';
import { DatabaseOperations } from '../_shared/database-operations.ts';
import { MultiTenantDatabaseOperations } from '../_shared/multi-tenant-database-operations.ts';
import { EnhancedRetryStrategies } from '../_shared/enhanced-retry-strategies.ts';
import { canGatherSource } from '../_shared/liveFeeds.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Reuse the exact topic ingestion path in this existing, separate worker pool.
  // Legacy single-source requests below retain their original behaviour.
  const payload = await req.clone().json().catch(() => null);
  if (payload?.topicId && Array.isArray(payload.sourceIds)) {
    if (payload.sourceIds.length !== 1) {
      return new Response(JSON.stringify({ error: 'One source is required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    return handleTopicGather(req);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseServiceKey) {
    console.error('❌ Missing Supabase environment variables');
    return new Response(
      JSON.stringify({ error: 'Server configuration error' }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);
  const startTime = Date.now();

  // Parse request body once and make variables available for error handling
  const { feedUrl, sourceId, region } = await req.json();

{ const _deny = await requireFeedCaller(req, createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), corsHeaders, { sourceIds: [sourceId] }); if (_deny) return _deny; }

    // Server-side fetches only reach public web addresses.
    if (feedUrl && !(await isPublicHttpUrl(String(feedUrl)))) return new Response(JSON.stringify({ error: 'That address is not allowed' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  try {

    if (!feedUrl || !sourceId || !region) {
      return new Response(
        JSON.stringify({ error: 'Missing required parameters: feedUrl, sourceId, region' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    console.log(`🚀 Universal scraper started for source: ${sourceId}, region: ${region}`);
    console.log(`🌐 Target URL: ${feedUrl}`);

    // Get source information
    const { data: sourceInfo, error: sourceError } = await supabase
      .from('content_sources')
      .select('*')
      .eq('id', sourceId)
      .maybeSingle();

    if (sourceError || !sourceInfo) {
      console.error('❌ Source not found:', sourceError);
      return new Response(
        JSON.stringify({ error: 'Source not found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    if (!(await canGatherSource(supabase, sourceInfo.topic_id, sourceId))) {
      return new Response(JSON.stringify({ success: true, skipped: true, reason: 'Feed or source unavailable', articlesStored: 0 }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Find the associated regional topic for this source and region
    let topicId = null;
    let topicConfig = null;
    let otherRegionalTopics: any[] = [];

    if (sourceInfo.topic_id) {
      topicId = sourceInfo.topic_id;
      
      // Get topic configuration
      const { data: topicData, error: topicError } = await supabase
        .from('topics')
        .select('*')
        .eq('id', topicId)
        .maybeSingle();

      if (topicData && !topicError) {
        topicConfig = {
          id: topicData.id,
          topic_type: topicData.topic_type,
          keywords: topicData.keywords || [],
          region: topicData.region,
          landmarks: topicData.landmarks || [],
          postcodes: topicData.postcodes || [],
          organizations: topicData.organizations || []
        };

        // Get other regional topics for dynamic negative scoring
        if (topicData.topic_type === 'regional') {
          const { data: otherTopics } = await supabase
            .from('topics')
            .select('region, keywords, landmarks')
            .eq('topic_type', 'regional')
            .neq('id', topicId)
            .eq('is_active', true);

          otherRegionalTopics = otherTopics?.map(topic => ({
            keywords: topic.keywords || [],
            landmarks: topic.landmarks || [],
            postcodes: [],
            organizations: [],
            region_name: topic.region || 'Unknown'
          })) || [];
        }

        console.log(`📍 Using topic: ${topicData.name} (${topicData.topic_type})`);
      }
    } else {
      // A source with no feed is skipped: guessing a feed by region could hand one customer's stories to another.
      console.warn(`⚠️ Source ${sourceId} has no feed; skipped`);
      return new Response(
        JSON.stringify({ success: false, error: 'Source has no feed', articlesStored: 0 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }


    // Initialize fast-track scraping system for better performance
    const fastTrackScraper = new FastTrackScraper(supabase);
    const dbOps = new DatabaseOperations(supabase);
    const multiTenantDbOps = new MultiTenantDatabaseOperations(supabase as any);

    // Execute fast-track scraping with timeout protection
    console.log(`🔄 Starting fast-track scraping for ${sourceInfo.source_name}`);
    const scrapingResult = await fastTrackScraper.scrapeContent(
      feedUrl,
      sourceId,
      {
        userAgent: 'eeZee Universal Scraper/1.0',
        timeout: 20000,
        maxRetries: 3,
        retryDelay: 2000
      }
    );

    // Only track multi-tenant storage metrics (legacy removed)
    let multiTenantStoredCount = 0;

    // Check for "soft failures" - successful scraping but blocked content
    const invalidContentErrors = scrapingResult.errors.filter(error => 
      error.includes('INVALID_CONTENT')
    ).length;
    
    const invalidContentPercentage = scrapingResult.articlesFound > 0 ? 
      (invalidContentErrors / scrapingResult.articlesFound) * 100 : 0;
    
    // Trigger AI fallback if >80% of articles fail with INVALID_CONTENT (blocked source)
    if (invalidContentPercentage > 80 && scrapingResult.articlesFound > 0) {
      console.log(`🚨 Source appears blocked: ${invalidContentPercentage.toFixed(1)}% INVALID_CONTENT errors`);
      console.log(`🤖 Triggering AI recovery fallback...`);
      
      try {
        const aiRecoveryResult = await supabase.functions.invoke('ai-scraper-recovery', {
          body: { 
            feedUrl, 
            sourceId, 
            failureType: 'access_denied',
            region 
          }
        });

        if (aiRecoveryResult.data && !aiRecoveryResult.error && 
            aiRecoveryResult.data.success && aiRecoveryResult.data.articlesStored > 0) {
          console.log(`✅ AI recovery successful: ${aiRecoveryResult.data.articlesStored} articles recovered`);
          
          // Update metrics and log success
          const responseTime = Date.now() - startTime;
          await dbOps.updateSourceMetrics(sourceId, true, 'ai-scraper-recovery', responseTime);
          
          await dbOps.logSystemEvent('info', 
            `AI fallback successful for blocked source: ${aiRecoveryResult.data.articlesStored} articles`,
            { sourceId, region, topicId, method: 'ai-scraper-recovery', articlesRecovered: aiRecoveryResult.data.articlesStored },
            'universal-scraper'
          );
          
          return new Response(JSON.stringify({
            success: true,
            method: 'ai-scraper-recovery',
            articlesFound: aiRecoveryResult.data.articlesStored,
            articlesScraped: aiRecoveryResult.data.articlesStored,
            articlesStored: aiRecoveryResult.data.articlesStored,
            multiTenantArticlesStored: 0, // AI recovery uses legacy storage
            duplicatesSkipped: 0,
            filteredForRelevance: 0,
            responseTime,
            errors: [],
            dualStorageEnabled: topicId ? true : false,
            fallbackUsed: true,
            blockedSourceRecovered: true,
            message: `AI recovery successful: ${aiRecoveryResult.data.articlesStored} articles recovered from blocked source`
          }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        } else {
          console.log(`❌ AI recovery failed or returned no articles`);
        }
      } catch (aiError) {
        console.error(`❌ AI recovery error:`, aiError);
      }
    }

    if (scrapingResult.success && scrapingResult.articles.length > 0) {
      console.log(`✅ Scraping successful: ${scrapingResult.articles.length} articles found`);
      
      // Store articles in multi-tenant system only (no legacy dual-write)
      if (topicId && topicConfig) {
        console.log(`🔄 Storing articles in multi-tenant system for topic: ${topicId}`);
        const multiTenantResult = await multiTenantDbOps.storeArticles(
          scrapingResult.articles,
          topicId,
          sourceId
        );
        
        multiTenantStoredCount = multiTenantResult.articlesProcessed;
        console.log(`📊 Multi-tenant storage: ${multiTenantStoredCount} articles processed`);
      } else {
        console.log(`⚠️ No topic available for multi-tenant storage`);
      }

      console.log(`📊 Storage complete: Multi-tenant: ${multiTenantStoredCount} articles processed`);
    } else {
      console.log(`❌ Scraping failed or no articles found`);
    }

    // Update source metrics with actual articles stored count
    const responseTime = Date.now() - startTime;
    await dbOps.updateSourceMetrics(
      sourceId,
      scrapingResult.success,
      scrapingResult.method,
      responseTime,
      multiTenantStoredCount // Use multi-tenant count only
    );

    // Log system event
    await dbOps.logSystemEvent(
      scrapingResult.success ? 'info' : 'warn',
      `Universal scraper completed for ${sourceInfo.source_name}`,
      {
        sourceId,
        region,
        topicId,
        method: scrapingResult.method,
        articlesFound: scrapingResult.articlesFound,
        articlesScraped: scrapingResult.articlesScraped,
        multiTenantStored: multiTenantStoredCount,
        responseTime,
        errors: scrapingResult.errors,
        topicAssigned: topicId ? true : false
      },
      'universal-scraper'
    );

    return new Response(
      JSON.stringify({
        success: scrapingResult.success,
        method: scrapingResult.method,
        articlesFound: scrapingResult.articlesFound,
        articlesScraped: scrapingResult.articlesScraped,
        articlesStored: multiTenantStoredCount,
        responseTime,
        errors: scrapingResult.errors,
        message: scrapingResult.success 
          ? `Successfully scraped ${multiTenantStoredCount} articles using ${scrapingResult.method}`
          : `Scraping failed: ${scrapingResult.errors.join(', ')}`
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('❌ Universal scraper error:', error);
    
    // ENHANCED: Multiple fallback system for failed scraping
    console.log('🔄 Trying enhanced fallback system...');
    try {
      // Use already parsed request data instead of parsing again
      const supabase = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
      );
      
      const fallbackMethods = ['beautiful-soup-scraper', 'screenshot-ai-scraper', 'ai-scraper-recovery'];
      let fallbackSuccess = false;
      
      for (const method of fallbackMethods) {
        try {
          console.log(`🔄 Trying fallback method: ${method}`);
          const fallbackResult = await supabase.functions.invoke(method, {
            body: { feedUrl, sourceId, region, timeout: 30000 }
          });

          if (fallbackResult.data && !fallbackResult.error && fallbackResult.data.articlesStored > 0) {
            console.log(`✅ Fallback successful with ${method}: ${fallbackResult.data.articlesStored} articles`);
            
            // Update source to use successful method
            const dbOps = new DatabaseOperations(supabase);
            const responseTime = Date.now() - startTime;
            await dbOps.updateSourceMetrics(sourceId, true, method, responseTime);
            
            await dbOps.logSystemEvent('info', 
              `Fallback scraping successful with ${method}: ${fallbackResult.data.articlesStored} articles`,
              { sourceId, method, articles: fallbackResult.data.articlesStored },
              'universal-scraper'
            );
            
            fallbackSuccess = true;
            return new Response(JSON.stringify({
              ...fallbackResult.data,
              method: method,
              fallback_used: true,
              response_time: responseTime
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
          }
          } catch (methodError) {
            console.error(`❌ Fallback method ${method} failed:`, methodError);
            continue;
          }
      }
      
      if (!fallbackSuccess) {
        const dbOps = new DatabaseOperations(supabase);
        await dbOps.logSystemEvent('error', 
          `All scraping methods failed including fallbacks`,
          { sourceId, primaryError: error instanceof Error ? error.message : String(error), fallbackMethods },
          'universal-scraper'
        );
      }
    } catch (fallbackError) {
      console.error('❌ Enhanced fallback system exception:', fallbackError);
    }
    
    // Log error event with more context and diagnosis
    try {
      const dbOps = new DatabaseOperations(supabase);
      await dbOps.logSystemEvent(
        'error',
        `Universal scraper failed: ${error instanceof Error ? error.message : String(error)}`,
        { 
          error: error instanceof Error ? error.message : String(error), 
          stack: error instanceof Error ? error.stack : undefined,
          sourceId: sourceId || 'unknown',
          feedUrl: feedUrl || 'unknown',
          region: region || 'unknown',
          duration_ms: Date.now() - startTime,
          error_category: error instanceof Error && error.message.includes('residential') ? 'ip_blocked' :
                         error instanceof Error && error.message.includes('timeout') ? 'timeout' :
                         error instanceof Error && error.message.includes('404') ? 'not_found' :
                         'unknown',
          timestamp: new Date().toISOString()
        },
        'universal-scraper'
      );
      
      // Also update source error tracking
      if (sourceId) {
        await supabase
          .from('content_sources')
          .update({
            last_error: error instanceof Error ? error.message : String(error),
            last_error_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .eq('id', sourceId);
      }
    } catch (logError) {
      console.error('❌ Failed to log error:', logError);
    }

    return new Response(
      JSON.stringify({ 
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        message: 'Universal scraper encountered an error',
        fallback_attempted: true
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});