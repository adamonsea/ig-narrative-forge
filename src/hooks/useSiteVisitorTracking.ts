import { opt } from "@/lib/optionalProps";
import { useEffect, useRef } from 'react';
import { useLocation } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { applyExcludeLink, isExcludedBrowser } from '@/lib/filmPlays';
import { getVisitorId, getCachedCountry, onReaderTrackable, canTrackReader } from "@/lib/visitorIdentity";

interface PageClassification {
  pageType: string;
  topicSlug: string | null;
}

/**
 * Classify a page path into type and extract topic slug if applicable
 */
const classifyPage = (path: string): PageClassification => {
  // Homepage
  if (path === '/' || path === '') {
    return { pageType: 'homepage', topicSlug: null };
  }
  
  // Pricing page
  if (path === '/pricing') {
    return { pageType: 'pricing', topicSlug: null };
  }
  
  // Auth pages
  if (path === '/auth' || path.startsWith('/auth/')) {
    return { pageType: 'auth', topicSlug: null };
  }
  
  // Dashboard pages
  if (path === '/dashboard' || path.startsWith('/dashboard/') || path.startsWith('/topic/')) {
    return { pageType: 'dashboard', topicSlug: null };
  }
  
  // Admin pages
  if (path.startsWith('/admin')) {
    return { pageType: 'admin', topicSlug: null };
  }
  
  // Play mode: /play/:topicSlug (with optional trailing segments)
  const playMatch = path.match(/^\/play\/([^/]+)/);
  if (playMatch) {
    return { pageType: 'play', topicSlug: playMatch[1]! };
  }
  const feedPlayMatch = path.match(/^\/feed\/([^/]+)\/play(?:\/|$)/);
  if (feedPlayMatch) {
    return { pageType: 'play', topicSlug: feedPlayMatch[1]! };
  }
  
  // Story page: /feed/:topicSlug/story/:storyId
  const storyMatch = path.match(/^\/feed\/([^/]+)\/story\/[^/]+/);
  if (storyMatch) {
    return { pageType: 'story', topicSlug: storyMatch[1]! };
  }
  
  // Feed sub-routes: /feed/:topicSlug/(about|archive|daily|weekly|widget|briefings)
  const feedSubRouteMatch = path.match(/^\/feed\/([^/]+)\/(about|archive|daily|weekly|widget|briefings)/);
  if (feedSubRouteMatch) {
    return { pageType: 'feed', topicSlug: feedSubRouteMatch[1]! };
  }
  
  // Feed page: /feed/:topicSlug (base feed URL)
  const feedMatch = path.match(/^\/feed\/([^/]+)/);
  if (feedMatch) {
    return { pageType: 'feed', topicSlug: feedMatch[1]! };
  }
  
  // Default to other
  return { pageType: 'other', topicSlug: null };
};

// Cache for topic slug -> ID mapping
const topicIdCache = new Map<string, string>();

/**
 * Hook to track site-wide visitor activity on ALL pages
 * Unlike useVisitorTracking, this doesn't require a topicId
 */
export const useSiteVisitorTracking = () => {
  const location = useLocation();
  const hasTracked = useRef<Set<string>>(new Set());
  const visitorId = useRef<string>('');

  useEffect(() => {
    const pagePath = location.pathname;
    const today = new Date().toISOString().split('T')[0];
    const trackKey = `${pagePath}:${today}`;
    
    // Skip if already tracked this path today
    applyExcludeLink();
    if (isExcludedBrowser()) return;
    if (hasTracked.current.has(trackKey)) return;

    const trackVisit = async () => {
      if (hasTracked.current.has(trackKey) || !canTrackReader()) return;
      hasTracked.current.add(trackKey);
      visitorId.current = getVisitorId('sv');
      try {
        const { pageType, topicSlug } = classifyPage(pagePath);
        
        // Fetch country code and topic ID in parallel
        const countryCode = getCachedCountry();
        const topicId = await resolveTopicId(topicSlug);

        // Insert the visit record
        await supabase
          .from('site_visits')
          .insert({
            visitor_id: visitorId.current,
            page_path: pagePath,
            page_type: pageType,
            topic_id: topicId,
            user_agent: navigator.userAgent,
            referrer: document.referrer || null,
            ...opt("visit_date", today),
            country_code: countryCode
          });
      } catch (error) {
        console.debug('Site visit tracking failed:', error);
      }
    };
    
    // Helper to resolve topic slug to ID (case-insensitive)
    // Uses RPC to bypass RLS is_active filter - visitors should be tracked on all topics
    async function resolveTopicId(topicSlug: string | null): Promise<string | null> {
      if (!topicSlug) return null;
      
      // Normalize to lowercase for consistent caching
      const normalizedSlug = topicSlug.toLowerCase();
      
      // Check cache first
      if (topicIdCache.has(normalizedSlug)) {
        return topicIdCache.get(normalizedSlug) || null;
      }
      
      try {
        // Use RPC call to get topic ID without RLS restrictions
        // This ensures visitor tracking works even for inactive topics
        const { data: topicId, error } = await supabase
          .rpc('get_topic_id_by_slug' as any, { topic_slug: normalizedSlug });
        
        if (!error && topicId && typeof topicId === 'string') {
          topicIdCache.set(normalizedSlug, topicId);
          return topicId;
        }
      } catch {
        // Fallback below
      }
      
      // Fallback to direct query (for topics that pass RLS)
      const { data: topic } = await supabase
        .from('topics')
        .select('id')
        .ilike('slug', normalizedSlug)
        .maybeSingle();
      
      if (topic?.id) {
        topicIdCache.set(normalizedSlug, topic.id);
        return topic.id;
      }
      
      return null;
    }

    // Record only once a real person has touched, moved, scrolled or typed (bots that just load never count).
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = onReaderTrackable(() => { timer = setTimeout(trackVisit, 150); });

    return () => { unsubscribe(); if (timer) clearTimeout(timer); };
  }, [location.pathname]);

  return visitorId.current;
};
