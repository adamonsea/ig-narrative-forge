import { requireFeedCaller, isSystemCaller } from '../_shared/auth.ts';
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1';

import { isArchivedFeed } from '../_shared/liveFeeds.ts';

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
    const { articles, topicId } = await req.json();
{ const _deny = await requireFeedCaller(req, createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), corsHeaders, { topicId }); if (_deny) return _deny; }

    if (await isArchivedFeed(supabase, topicId)) {
      return new Response(JSON.stringify({ success: true, skipped: true, reason: 'Feed unavailable', inserted: 0 }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    console.log(`🛡️ Processing ${articles.length} articles with duplicate prevention for topic ${topicId}`);

    let insertedCount = 0;
    let duplicatesSkipped = 0;
    let errors = 0;

    for (const article of articles) {
      try {
        // Check for existing article with same normalized URL
        const { data: normalizeResult } = await supabase.rpc('normalize_url', { 
          input_url: article.source_url 
        });
        
        if (!normalizeResult) {
          console.log('⚠️ Could not normalize URL:', article.source_url);
          continue;
        }

        // Check for existing articles with same normalized URL within the same topic
        const { data: existingArticles } = await supabase
          .from('articles')
          .select('id, title, processing_status')
          .eq('source_url', article.source_url)
          .eq('topic_id', topicId)
          .not('processing_status', 'eq', 'discarded');

        if (existingArticles && existingArticles.length > 0) {
          console.log(`⚡ Skipping duplicate URL: ${article.source_url} (existing: ${existingArticles[0].id})`);
          duplicatesSkipped++;
          
          // Update the existing article's timestamp to mark as recently seen
          await supabase
            .from('articles')
            .update({ 
              updated_at: new Date().toISOString(),
              import_metadata: {
                duplicate_prevented: true,
                last_seen: new Date().toISOString(),
                scraper_version: 'duplicate-prevention-v1'
              }
            })
            .eq('id', existingArticles[0].id);
          
          continue;
        }

        // Insert the article (trigger will handle additional duplicate detection)
        const { error: insertError } = await supabase
          .from('articles')
          .insert({
            ...pickArticleFields(article),
            topic_id: topicId,
            processing_status: 'new',
            import_metadata: {
              ...article.import_metadata,
              scraper_version: 'duplicate-prevention-v1',
              duplicate_check_enabled: true
            }
          });

        if (insertError) {
          // Check if it's a duplicate prevention error
          if (insertError.message.includes('DUPLICATE_ARTICLE_PREVENTED')) {
            console.log(`⚡ Duplicate prevented by trigger: ${article.title}`);
            duplicatesSkipped++;
          } else {
            console.error('Error inserting article:', insertError);
            errors++;
          }
        } else {
          insertedCount++;
          console.log(`✅ Inserted: ${article.title}`);
        }
      } catch (error: any) {
        if (error.message.includes('DUPLICATE_ARTICLE_PREVENTED')) {
          console.log(`⚡ Duplicate prevented: ${article.title}`);
          duplicatesSkipped++;
        } else {
          console.error('Error processing article:', error);
          errors++;
        }
      }
    }

    const result = {
      success: true,
      total_processed: articles.length,
      inserted: insertedCount,
      duplicates_skipped: duplicatesSkipped,
      errors: errors,
      message: `Processed ${articles.length} articles: ${insertedCount} inserted, ${duplicatesSkipped} duplicates skipped, ${errors} errors`
    };

    console.log('🎯 Scraping results:', result);

    return new Response(
      JSON.stringify(result),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in duplicate-prevention-scraper:', error);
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
/** Only known article fields from the request reach the insert; everything else is dropped. */
const ARTICLE_FIELDS = ['title', 'body', 'source_url', 'canonical_url', 'author', 'published_at', 'image_url', 'summary', 'word_count', 'region', 'image_credit', 'language', 'category', 'keywords', 'tags'] as const;
function pickArticleFields(a: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of ARTICLE_FIELDS) if (a && a[k] !== undefined) out[k] = a[k];
  return out;
}
