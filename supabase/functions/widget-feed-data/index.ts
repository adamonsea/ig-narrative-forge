// access: public — reader-facing or public data only; never returns a private feed's content.
import { sizedImageUrl } from '../_shared/sizedImage.ts';
import { safeItem } from './safeOutput.ts';
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { WIDGET_SOURCE_NAMES } from "../_shared/publisherNames.ts";
import { widgetSourceKey, widgetSourceList } from "../_shared/widgetSourceIdentity.ts";
import { SITE_URL } from "../_shared/brandConfig.ts";
import { formatPrice, feedCurrency } from "../_shared/currency.ts";
import { firstWidgetTab, mixWidgetCards, parseWidgetContent, parseWidgetStyle, resolveWidgetContent } from "../_shared/widgetContent.ts";
import { EVENT_CATEGORY_LABELS } from "../_shared/eventCategories.ts";
import { eventHeadline } from "../_shared/eventTitle.ts";
import { currentFeedSlug } from "../_shared/feedSlug.ts";

// Upcoming events looked up per widget request (also the cap on the "N events coming up" count)
const WIDGET_CARD_PICTURE_WIDTH = 640;
const EVENTS_LOOKUP = 50;
// Only Curatr's stored copies of event photos are shown, never the venue's own image address
const STORED_EVENT_PHOTO = /^[0-9a-f-]{36}\/events\/[0-9a-f-]{36}(-v\d+)?\.(webp|jpg)$/i;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  // Enhanced caching: 5 min fresh, serve stale for 1 hour while revalidating, 
  // serve stale for 24 hours on backend errors
  'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600, stale-if-error=86400',
};

const QUERY_TIMEOUT_MS = 8000; // 8 second timeout for database queries

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const feedSlug = url.searchParams.get('feed');
    const maxStories = Math.min(Math.max(parseInt(url.searchParams.get('max') || '5'), 1), 10);
    const mode = url.searchParams.get('mode');
    const requestedContent = parseWidgetContent(url.searchParams.get('content'));
    const style = parseWidgetStyle(url.searchParams.get('style'));

    const displayNameFor = (name: string | null): string | null => {
      if (!name) return name;
      const key = name.trim().toLowerCase();
      return WIDGET_SOURCE_NAMES[key] || name;
    };

    // Optional per-embed source controls (comma separated publication names)
    const allowedSources = widgetSourceList(url.searchParams.get('sources'));
    const featuredSources = widgetSourceList(url.searchParams.get('featured'), true);
    // Events sources this embed leaves out (by the event's source name)
    const hiddenEventSources = new Set(
      (url.searchParams.get('hideEventSources') || '').slice(0, 1200).split(',')
        .map(n => n.trim().toLowerCase()).filter(n => n.length > 0 && n.length <= 80).slice(0, 50),
    );
    const MAX_FEATURED = 3;
    // How long each featured source keeps its featured slot (default 2 days).
    // Accepts a single value applied to all, or a comma list aligned with `featured`.
    // Floor of 3 days so low-frequency featured sources (e.g. The Argus) don't
    // age out of the strip when there's simply no fresher story from them.
    const FEATURED_DAYS_FLOOR = 3;
    const rawFeaturedDays = (url.searchParams.get('featuredDays') || '').slice(0, 120);
    const clampDays = (n: number) => (Number.isFinite(n) ? Math.min(5, Math.max(FEATURED_DAYS_FLOOR, Math.round(n))) : FEATURED_DAYS_FLOOR);
    const featuredDaysParts = rawFeaturedDays
      .split(',')
      .map(v => clampDays(parseInt(v.trim(), 10)));
    const featuredDaysBySource = new Map<string, number>();
    featuredSources.forEach((name, i) => {
      const days = featuredDaysParts.length === 1
        ? featuredDaysParts[0]
        : (featuredDaysParts[i] ?? FEATURED_DAYS_FLOOR);
      featuredDaysBySource.set(name, days);
    });
    const featuredMaxAgeMinutesFor = (name: string) =>
      (featuredDaysBySource.get(name) ?? FEATURED_DAYS_FLOOR) * 24 * 60;

    if (!feedSlug) {
      return new Response(
        JSON.stringify({ error: 'Missing required parameter: feed' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`📰 Widget request for feed: ${feedSlug}, max: ${maxStories}`);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Create abort controller for query timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      console.warn(`⏱️ Query timeout after ${QUERY_TIMEOUT_MS}ms for feed: ${feedSlug}`);
      controller.abort();
    }, QUERY_TIMEOUT_MS);

    const liveSlug = await currentFeedSlug(supabase, feedSlug);
    try {
      // Fetch topic/feed data (PUBLIC ONLY)
      // Accepts either:
      // - topic.slug (preferred)
      // - exact region match (case-insensitive)
      // - exact name match (case-insensitive)
      const { data: topic, error: topicError } = await supabase
        .from('topics')
        .select('id, name, slug, region, branding_config, created_by, public_widget_builder_enabled, use_publisher_photos, feed_lead, events_enabled, event_currency')
        .eq('is_public', true)
        .eq('is_archived', false)
        .or(`slug.eq.${orValue(liveSlug)},region.ilike.${orValue(feedSlug)},name.ilike.${orValue(feedSlug)}`)
        .abortSignal(controller.signal)
        .maybeSingle();

      clearTimeout(timeoutId);

      if (topicError || !topic) {
        console.error('Public feed not found:', { feedSlug, topicError });
        return new Response(
          JSON.stringify({ error: 'Feed not found', feed: feedSlug }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const { data: hasPro } = await supabase.rpc('has_pro_access', { p_user_id: topic.created_by });
      if (!topic.public_widget_builder_enabled || !hasPro) {
        return new Response(JSON.stringify({ error: 'Widget not available', feed: feedSlug }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      // Source discovery mode: list publications recently seen in this feed
      if (mode === 'sources') {
        const { data: recent, error: recentError } = await supabase
          .from('stories')
          .select('publication_name, articles(source_url), topic_articles!inner(topic_id)')
          .eq('topic_articles.topic_id', topic.id)
          .eq('is_published', true)
          .eq('status', 'published')
          .order('created_at', { ascending: false })
          .limit(500);

        // Every active source on this feed, so quiet ones still show (count 0)
        const { data: feedSources } = await supabase
          .from('topic_sources')
          .select('content_sources(canonical_domain)')
          .eq('topic_id', topic.id)
          .eq('is_active', true);

        if (recentError) {
          console.error('Error fetching feed sources:', recentError);
          return new Response(
            JSON.stringify({ error: 'Failed to fetch sources' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const counts = new Map<string, number>();
        for (const row of recent || []) {
          let name: string | null = (row as any).publication_name?.trim() || null;
          if (!name) {
            const su = (row as any).articles?.source_url;
            if (su) {
              try { name = new URL(su).hostname.replace(/^www\./, ''); } catch { /* ignore */ }
            }
          }
          if (!name) continue;
          counts.set(name, (counts.get(name) || 0) + 1);
        }
        const seen = new Set(Array.from(counts.keys()).map(n => n.toLowerCase()));
        for (const row of feedSources || []) {
          const domain = ((row as any).content_sources?.canonical_domain || '').trim().toLowerCase().replace(/^www\./, '');
          if (!domain || !domain.includes('.') || seen.has(domain)) continue;
          seen.add(domain);
          counts.set(domain, 0);
        }

        const sources = Array.from(counts.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count);

        // Events sources: upcoming published events per source name
        const { data: upcoming } = await supabase
          .from('events')
          .select('source_name')
          .eq('topic_id', topic.id)
          .eq('status', 'published')
          .gte('start_date', new Date().toISOString().slice(0, 10))
          .limit(1000);
        const eventCounts = new Map<string, number>();
        for (const row of upcoming || []) {
          const name = ((row as any).source_name || '').trim();
          if (name) eventCounts.set(name, (eventCounts.get(name) || 0) + 1);
        }
        const eventSources = Array.from(eventCounts.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count);

        return new Response(
          JSON.stringify({ feed: { id: topic.id, name: topic.name, slug: topic.slug }, sources, eventSources }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Extract branding from config with optimized variants
      const branding = topic.branding_config || {};
      const iconVariants = branding.icon_variants || {};
      const logoVariants = branding.logo_variants || {};
      
      let feedData: any = {
        id: topic.id,
        name: topic.name,
        slug: topic.slug,
        // Use optimized widget-sized images when available
        logo_url: logoVariants['thumbnail'] || branding.logo_url || null,
        icon_url: iconVariants['widget'] || iconVariants['favicon'] || branding.icon_url || null,
        brand_color: branding.primary_color || branding.brand_color || '#3b82f6',
      };

      // Create new timeout for stories query
      const storiesController = new AbortController();
      const storiesTimeoutId = setTimeout(() => {
        console.warn(`⏱️ Stories query timeout after ${QUERY_TIMEOUT_MS}ms for feed: ${feedSlug}`);
        storiesController.abort();
      }, QUERY_TIMEOUT_MS);

      // Fetch more stories than needed to filter for those with images
      // Fetch more stories than needed to filter for those with images (and, when a
      // per-embed source filter is present, to still have enough after filtering)
      const fetchLimit = Math.min(allowedSources.length > 0 ? maxStories * 8 : maxStories * 3, 80);
      
      // Calculate rolling 7-day window (now minus 7 days)
      const now = new Date();
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      
      // Parallel fetch: stories for widget + weekly stats (+ featured candidates)
      // Featured sources are often lower-volume, so their stories can fall outside
      // the "newest N" window — fetch them separately so the featured strip works.
      const storySelect = `
          id,
          title,
          created_at,
          published_at,
          publication_name,
          article_id,
          cover_illustration_url,
          articles(source_url, image_url),
          topic_articles!inner(topic_id),
          slides(content, slide_number)
        `;
      const featuredWindowStart = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
      // Events follow the feed's own switches: on for the feed and shown in it
      const eventsSwitchedOn = (topic as any).events_enabled === true;
      const eventsLed = (topic as any).feed_lead === 'events';
      const [storiesResult, weeklyStatsResult, featuredResult, eventsShownResult, eventsResult] = await Promise.all([
        supabase
        .from('stories')
        .select(storySelect)
          .eq('topic_articles.topic_id', topic.id)
          .eq('is_published', true)
          .eq('status', 'published')
          .order('created_at', { ascending: false })
          .abortSignal(storiesController.signal)
          .limit(fetchLimit),

        // Rolling 7-day count + newest story timestamp (filtered by topic)
        supabase
          .from('stories')
          .select('created_at, topic_articles!inner(topic_id)', { count: 'exact', head: false })
          .eq('topic_articles.topic_id', topic.id)
          .eq('is_published', true)
          .eq('status', 'published')
          .gte('created_at', sevenDaysAgo.toISOString())
          .order('created_at', { ascending: false })
          .limit(1),

        featuredSources.length > 0
          ? supabase
            .from('stories')
            .select(storySelect)
            .eq('topic_articles.topic_id', topic.id)
            .eq('is_published', true)
            .eq('status', 'published')
            .in('publication_name', featuredSources)
            .gte('created_at', featuredWindowStart.toISOString())
            .order('created_at', { ascending: false })
            .abortSignal(storiesController.signal)
            .limit(MAX_FEATURED * 3)
          : Promise.resolve({ data: [], error: null } as any),

        eventsSwitchedOn
          ? supabase
            .from('topic_insight_settings')
            .select('events_cards_enabled')
            .eq('topic_id', topic.id)
            .abortSignal(storiesController.signal)
            .maybeSingle()
          : Promise.resolve({ data: null, error: null } as any),

        eventsSwitchedOn
          ? supabase
            .rpc('get_topic_events_feed', { p_topic_id: topic.id, p_limit: EVENTS_LOOKUP, p_offset: 0 })
            .abortSignal(storiesController.signal)
          : Promise.resolve({ data: [], error: null } as any),
      ]);

      clearTimeout(storiesTimeoutId);

      const { data: stories, error: storiesError } = storiesResult;

      if (storiesError) {
        console.error('Error fetching stories:', storiesError);
        return new Response(
          JSON.stringify({ error: 'Failed to fetch stories' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Merge featured candidates into the story pool (dedupe by id)
      const seenIds = new Set((stories || []).map((s: any) => s.id));
      const mergedStories = [
        ...(stories || []),
        ...((featuredResult?.data || []).filter((s: any) => !seenIds.has(s.id))),
      ];

      // Extract weekly stats (graceful fallback if query fails)
      const storiesThisWeek = weeklyStatsResult.count || 0;
      const newestStoryTime = weeklyStatsResult.data?.[0]?.created_at;
      const newestStoryAgeMinutes = newestStoryTime 
        ? Math.floor((Date.now() - new Date(newestStoryTime).getTime()) / 60000)
        : null;

      // Build story URLs with source attribution and images - filter to only stories with images
      const baseUrl = SITE_URL;
      const allFormatted = mergedStories
        .map(story => {
          const imageUrl = story.cover_illustration_url || ((topic as any)?.use_publisher_photos === false ? null : story.articles?.image_url) || null;
          
          // Skip stories without images
          if (!imageUrl) return null;
          
          const sourceUrl = story.articles?.source_url || null;
          let fallbackSourceName: string | null = null;
          if (sourceUrl) {
            try {
              fallbackSourceName = new URL(sourceUrl).hostname.replace(/^www\./, '');
            } catch {
              // ignore invalid URLs
            }
          }

          // Use the first slide's rewritten headline if available, fallback to original title
          const firstSlide = story.slides?.find(s => s.slide_number === 1);
          const headline = firstSlide?.content || story.title;

          // Calculate story age in minutes for freshness indicator
          // Use published_at (when story became visible in feed) instead of created_at (when record was created)
          const publishedTime = story.published_at || story.created_at;
          const storyAgeMinutes = Math.floor((Date.now() - new Date(publishedTime).getTime()) / 60000);

          const rawSourceName = story.publication_name || fallbackSourceName;
          return {
            id: story.id,
            title: headline,
            url: `${baseUrl}/feed/${topic.slug}/story/${story.id}`,
            published_at: story.created_at,
            age_minutes: storyAgeMinutes,
            // source_key: canonical domain used for featured/sources matching
            // source_name: human-readable title shown in the badge
            source_key: widgetSourceKey(rawSourceName),
            source_name: displayNameFor(rawSourceName),
            source_url: sourceUrl,
            image_url: imageUrl,
            // Cards are at most 280px wide: a 640px copy is sharp at 2x. The lead picture keeps the original.
            thumb_url: sizedImageUrl(imageUrl, WIDGET_CARD_PICTURE_WIDTH),
          };
        })
        .filter(Boolean) as any[]; // Remove nulls (stories without images)

      // Apply per-embed source filtering (falls back to the full list if it empties the widget)
      const norm = (s: string | null) => (s || '').trim().toLowerCase();
      let working = allFormatted;
      if (allowedSources.length > 0) {
        const filtered = allFormatted.filter(s => allowedSources.includes(norm(s.source_key)));
        if (filtered.length > 0) working = filtered;
      }

      // Social proof (curator/internal views excluded). Fails open to the old widget.
      let proof: any = null;
      try {
        const { data } = await supabase.rpc('get_widget_social_proof', {
          p_topic_id: topic.id,
          p_story_ids: working.map(s => s.id),
        });
        proof = data;
      } catch (e) {
        console.warn('social proof unavailable', e);
      }
      // "Most read" shelf: ranked by position-corrected headline stop score (story_stop_scores). Only stories
      // seen by 30+ distinct outside readers get a score; below 2 such stories the Featured strip stays.
      const stopScores: Record<string, number> = proof?.stop_scores || {};
      const MOST_READ_MIN_STORIES = 2;
      const READERS_MIN = 250;
      const mostRead = working
        .filter(s => typeof stopScores[s.id] === 'number')
        .sort((a, b) => stopScores[b.id] - stopScores[a.id])
        .slice(0, MAX_FEATURED);
      const readersAll = Number(proof?.readers_all_time || 0);
      feedData.readers_rounded = readersAll >= READERS_MIN ? Math.floor(readersAll / 50) * 50 : null;

      // Featured strip: up to 3 newest stories from nominated sources, then the rest newest-first
      let formattedStories: any[];
      if (mostRead.length >= MOST_READ_MIN_STORIES) {
        const ids = new Set(mostRead.map(s => s.id));
        formattedStories = [
          ...mostRead.map(s => ({ ...s, featured: true, most_read: true })),
          ...working.filter(s => !ids.has(s.id)),
        ].slice(0, maxStories);
      } else if (featuredSources.length > 0) {
        const featured = working
          .filter(s =>
            featuredSources.includes(norm(s.source_key)) &&
            (typeof s.age_minutes !== 'number' || s.age_minutes <= featuredMaxAgeMinutesFor(norm(s.source_key)))
          )
          .slice(0, MAX_FEATURED)
          .map(s => ({ ...s, featured: true }));
        const featuredIds = new Set(featured.map(s => s.id));
        const rest = working.filter(s => !featuredIds.has(s.id));
        formattedStories = [...featured, ...rest].slice(0, maxStories);
      } else {
        formattedStories = working.slice(0, maxStories);
      }
      
      // Add weekly stats to feed data
      feedData.stories_this_week = storiesThisWeek;
      feedData.newest_story_age_minutes = newestStoryAgeMinutes;
      const trendingId = proof?.trending_story_id;
      if (trendingId) {
        formattedStories = formattedStories.map(s => s.id === trendingId ? { ...s, trending: true } : s);
      }

      // Upcoming events (same list and order as the feed's individual event cards)
      const eventsShown = eventsSwitchedOn && (eventsShownResult as any)?.data?.events_cards_enabled === true;
      if ((eventsResult as any)?.error) console.warn('widget events unavailable', (eventsResult as any).error);
      const eventRows: any[] = eventsShown ? ((eventsResult as any)?.data || []) : [];
      const currency = feedCurrency((topic as any).event_currency, eventRows.map(e => e.source_url));
      const allEvents = eventRows
        .filter(e => typeof e.source_url === 'string' && /^https?:\/\//i.test(e.source_url))
        .filter(e => !hiddenEventSources.has(String(e.source_name || '').trim().toLowerCase()))
        .map(e => ({
          id: e.id,
          title: eventHeadline(e.title),
          start_date: e.start_date,
          start_time: typeof e.start_time === 'string' ? e.start_time.slice(0, 5) : null,
          venue: e.location || null,
          price: formatPrice(e.price, e.is_free, currency),
          category: e.event_type && e.event_type !== 'other'
            ? ((EVENT_CATEGORY_LABELS as Record<string, string>)[e.event_type] || null)
            : null,
          image_url: e.image_path && STORED_EVENT_PHOTO.test(e.image_path)
            ? `${supabaseUrl}/storage/v1/object/public/topic-assets/${e.image_path}`
            : null,
          url: e.source_url,
        }));

      const content = resolveWidgetContent(requestedContent, {
        eventsLed,
        eventsShown,
        storyCount: working.length,
        eventCount: allEvents.length,
      });
      feedData.lead = eventsLed ? 'events' : 'news';
      feedData.first_tab = firstWidgetTab(eventsLed);
      feedData.events_upcoming = allEvents.length;
      feedData.events_lookup = EVENTS_LOOKUP;

      console.log(`✅ Widget ${feedSlug}: ${content}, ${formattedStories.length} stories, ${allEvents.length} events (v4)`);

      const shownEvents = content === 'stories' ? [] : allEvents.slice(0, maxStories);
      const shownStories = content === 'events' ? [] : formattedStories;
      // Cards widgets showing both: one row in feed order (two of the lead stream, then one of the other)
      const mix = style === 'cards' && content === 'both'
        ? mixWidgetCards(shownStories.length, shownEvents.length, eventsLed, maxStories)
        : undefined;

      return new Response(
        JSON.stringify({
          feed: safeItem(feedData),
          content,
          style,
          ...(mix ? { mix } : {}),
          available: { stories: working.length > 0, events: allEvents.length > 0 },
          stories: shownStories.map(safeItem),
          events: shownEvents.map(safeItem),
        }),
        { 
          status: 200, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );

    } catch (abortError) {
      clearTimeout(timeoutId);
      
      // Check if this was a timeout abort
      if (abortError.name === 'AbortError') {
        console.error(`❌ Query aborted (timeout) for feed: ${feedSlug}`);
        return new Response(
          JSON.stringify({ error: 'Request timeout - please try again' }),
          { 
            status: 504, 
            headers: { 
              ...corsHeaders, 
              'Content-Type': 'application/json',
              // On timeout, allow CDN to serve stale content for longer
              'Cache-Control': 'public, max-age=0, stale-if-error=86400'
            } 
          }
        );
      }
      
      throw abortError;
    }

  } catch (error) {
    console.error('Widget feed error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

/** Quote a caller value for a PostgREST or() filter so it can never add or change filter terms. */
function orValue(v: unknown): string {
  return `"${String(v ?? '').replace(/[\\"]/g, '').replace(/[*%]/g, '').slice(0, 120)}"`;
}
