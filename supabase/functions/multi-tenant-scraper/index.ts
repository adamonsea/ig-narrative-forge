import { requireFeedCaller, isSystemCaller } from '../_shared/auth.ts';
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1';
import { canGatherSource } from '../_shared/liveFeeds.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ScrapingResult {
  success: boolean;
  articlesFound: number;
  articlesScraped: number;
  newContentCreated: number;
  topicArticlesCreated: number;
  errors: string[];
  method: string;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { feedUrl, topicId, sourceId, articles, maxAgeDays = 7 } = await req.json();
{ const _deny = await requireFeedCaller(req, createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), corsHeaders, { topicId, sourceIds: [sourceId] }); if (_deny) return _deny; }

    console.log('🧪 Multi-tenant scraper test started:', {
      topicId, sourceId, articlesCount: articles?.length || 0, maxAgeDays
    });

    if (!topicId || !articles || !Array.isArray(articles)) {
      throw new Error('Missing required parameters: topicId and articles array');
    }

    const { data: topic, error: topicError } = await supabase
      .from('topics').select('*').eq('id', topicId).single();

    if (topicError || !topic) {
      throw new Error(`Topic not found: ${topicError?.message}`);
    }
    if (!(await canGatherSource(supabase, topicId, sourceId))) {
      return new Response(JSON.stringify({ success: true, skipped: true, reason: 'Feed or source unavailable', articlesStored: 0 }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const result: ScrapingResult = {
      success: true, articlesFound: articles.length, articlesScraped: 0,
      newContentCreated: 0, topicArticlesCreated: 0, errors: [], method: 'multi-tenant-test'
    };

    for (const article of articles) {
      try {
        const normalizedUrl = normalizeUrl(article.source_url);
        const wordCount = calculateWordCount(article.body || '');
        const relevanceScore = calculateRelevanceScore(article, topic);
        const qualityScore = calculateQualityScore(article);

        console.log(`Processing: "${article.title}" - Quality: ${qualityScore}, Relevance: ${relevanceScore}, Words: ${wordCount}`);

        // Skip articles that are clearly snippets or too low quality
        if (wordCount < 100 || isContentSnippet(article.body || '', article.title || '')) {
          console.log(`⚠️ Skipping snippet/low-quality article: ${article.title}`);
          continue;
        }

        // Skip articles older than configured threshold
        const ageThresholdDate = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000);
        const articleDate = article.published_at ? new Date(article.published_at) : new Date();
        if (articleDate < ageThresholdDate) {
          console.log(`⏰ Skipping article older than ${maxAgeDays} days: ${article.title} (${articleDate.toISOString()})`);
          continue;
        }

        const { data: existingContent } = await supabase
          .from('shared_article_content').select('id').eq('normalized_url', normalizedUrl).maybeSingle();

        let sharedContentId;

        if (existingContent) {
          sharedContentId = existingContent.id;
          await supabase.from('shared_article_content')
            .update({ last_seen_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq('id', sharedContentId);
        } else {
          const { data: newContent, error: insertError } = await supabase
            .from('shared_article_content').insert({
              url: article.source_url, normalized_url: normalizedUrl, title: article.title,
              body: article.body, author: article.author, image_url: article.image_url,
              published_at: article.published_at, word_count: wordCount,
              source_domain: extractDomain(article.source_url),
              content_checksum: generateChecksum(article.title + article.body)
            }).select('id').single();

          if (insertError) throw insertError;
          sharedContentId = newContent.id;
          result.newContentCreated++;
        }

        await supabase.from('topic_articles').insert({
          shared_content_id: sharedContentId, topic_id: topicId, source_id: sourceId,
          regional_relevance_score: relevanceScore, content_quality_score: qualityScore,
          keyword_matches: findKeywordMatches(article, topic),
          processing_status: qualityScore >= 60 && relevanceScore >= 5 && wordCount >= 150 ? 'processed' : 'new',
          import_metadata: { test_run: true, source_url: article.source_url, processed_at: new Date().toISOString() }
        });

        result.articlesScraped++;
        result.topicArticlesCreated++;

      } catch (articleError) {
        console.error('Error processing article:', articleError);
        result.errors.push(`Article error: ${articleError instanceof Error ? articleError.message : String(articleError)}`);
      }
    }

    // Update source metrics properly
    if (sourceId) {
      // Get current metrics first
      const { data: currentSource } = await supabase
        .from('content_sources')
        .select('articles_scraped, success_count')
        .eq('id', sourceId)
        .single();
      
      const { error: updateError } = await supabase
        .from('content_sources')
        .update({
          articles_scraped: (currentSource?.articles_scraped || 0) + result.articlesScraped,
          last_scraped_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          success_count: (currentSource?.success_count || 0) + 1
        })
        .eq('id', sourceId);
        
      if (updateError) {
        console.error('Failed to update source metrics:', updateError);
      } else {
        console.log(`✅ Updated source metrics: +${result.articlesScraped} articles`);
      }
    }

    console.log('✅ Multi-tenant test completed:', result);
    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('❌ Multi-tenant test failed:', error);
    return new Response(JSON.stringify({
      success: false, articlesFound: 0, articlesScraped: 0, newContentCreated: 0,
      topicArticlesCreated: 0, errors: [error instanceof Error ? error.message : String(error)], method: 'multi-tenant-test'
    }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

function normalizeUrl(url: string): string {
  return url.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
}

function extractDomain(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function calculateWordCount(text: string): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(word => word.length > 0).length;
}

function calculateRelevanceScore(article: any, topic: any): number {
  if (!topic.keywords || topic.keywords.length === 0) return 50;
  const content = `${article.title} ${article.body}`.toLowerCase();
  
  const matches = topic.keywords.filter((keyword: string) => 
    content.includes(keyword.toLowerCase())
  ).length;
  
  return Math.min(100, 20 + (matches * 15));
}

function calculateQualityScore(article: any): number {
  let score = 0;
  const wordCount = calculateWordCount(article.body || '');
  if (wordCount >= 500) score += 50;
  else if (wordCount >= 300) score += 40;
  else if (wordCount >= 200) score += 35;
  else if (wordCount >= 150) score += 30;
  else if (wordCount >= 100) score += 25;
  else if (wordCount >= 50) score += 15;
  else if (wordCount >= 25) score += 10;
  
  if (article.author && article.author.length > 0) score += 15;
  if (article.published_at) score += 15;
  if (article.title && article.title.length >= 20) score += 15;
  else if (article.title && article.title.length >= 10) score += 10;
  if (article.image_url) score += 5;
  
  // Penalty for snippets
  if (isContentSnippet(article.body || '', article.title || '')) {
    score -= 30;
  }
  
  return Math.min(100, score);
}

function isContentSnippet(content: string, title: string): boolean {
  if (!content) return true;
  
  const wordCount = calculateWordCount(content);
  
  // Very short content is definitely a snippet
  if (wordCount < 25) return true;
  
  // Long articles (200+ words) are never snippets regardless of indicator words
  if (wordCount >= 200) return false;
  
  // Truncation indicators (strong signal — excludes 'subscribe'/'newsletter' which appear in full articles)
  const truncationIndicators = [
    'read more', 'continue reading', 'full story', 'view more',
    'the post', 'appeared first', 'original article',
    'click here', 'see more', 'read the full'
  ];
  
  const contentLower = content.toLowerCase();
  const hasTruncationIndicator = truncationIndicators.some(indicator => 
    contentLower.includes(indicator)
  );
  
  // Clear truncation signals
  const hasEllipsis = content.trim().endsWith('...') || content.trim().endsWith('…');
  const hasNoSentences = !content.includes('.') || content.split('.').length < 2;
  const isClearlyTruncated = hasEllipsis || hasNoSentences;
  
  // For medium-length content (25-199 words): only flag if truncation detected
  return (hasTruncationIndicator && wordCount < 100) || (isClearlyTruncated && wordCount < 75);
}

function findKeywordMatches(article: any, topic: any): string[] {
  if (!topic.keywords || topic.keywords.length === 0) return [];
  const content = `${article.title} ${article.body}`.toLowerCase();
  
  return topic.keywords.filter((keyword: string) => 
    content.includes(keyword.toLowerCase())
  );
}

function generateChecksum(content: string): string {
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16);
}