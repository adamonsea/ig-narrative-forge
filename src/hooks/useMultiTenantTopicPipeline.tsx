import { slidePrefetchIds } from "@/lib/deskSlidePrefetch";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { FEATURES } from '@/lib/featureFlags';
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useMultiTenantActions } from "@/hooks/useMultiTenantActions";
import { detectDuplicateGroups, DuplicateInfo } from "@/lib/titleSimilarity";
import { getDisplayDate } from "@/lib/displayDate";
import { readDeskMemory, readDeskStored, writeDeskSnapshot, clearDeskSnapshots } from "@/lib/deskCache";

export interface MultiTenantArticle {
  id: string;
  shared_content_id: string | null;
  topic_id: string;
  source_id: string | null;
  regional_relevance_score: number;
  content_quality_score: number;
  import_metadata: any;
  originality_confidence: number;
  created_at: string;
  updated_at: string;
  processing_status: string;
  keyword_matches: string[];
  url: string;
  normalized_url: string;
  title: string;
  body?: string | undefined;
  author?: string | undefined;
  image_url?: string | undefined;
  canonical_url?: string | undefined;
  content_checksum?: string | undefined;
  published_at?: string | undefined;
  word_count: number;
  language: string;
  source_domain?: string | undefined;
  last_seen_at: string;
  is_snippet?: boolean | undefined;
  article_type?: 'legacy' | 'multi_tenant' | undefined;
  /** Why Autopilot left it for the owner (written by auto-simplify-queue). */
  held_reason?: string | null | undefined;
  /** Own content: set only for articles from the owner's own source ('as_written' | 'summarise'). */
  own_mode?: 'as_written' | 'summarise' | null | undefined;
}

/** Hold reasons for a page of gathered articles (owner-scoped by RLS); empty on failure. */
async function fetchHeldReasons(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (ids.length === 0) return map;
  const { data } = await supabase.from('topic_articles').select('id, held_reason').in('id', ids).not('held_reason', 'is', null);
  for (const row of data || []) if (row.held_reason) map.set(row.id, row.held_reason);
  return map;
}

/** Own articles on this page and their mode (flag off or none: empty, no request). */
async function fetchOwnModes(ids: string[]): Promise<Map<string, 'as_written' | 'summarise'>> {
  const map = new Map<string, 'as_written' | 'summarise'>();
  if (!FEATURES.ownContent || ids.length === 0) return map;
  const { data } = await (supabase.from('topic_articles') as any).select('id, own_mode').in('id', ids).eq('is_own', true);
  for (const row of (data || []) as { id: string; own_mode: string | null }[]) map.set(row.id, row.own_mode === 'summarise' ? 'summarise' : 'as_written');
  return map;
}

export interface MultiTenantQueueItem {
  id: string;
  article_id?: string | null | undefined;
  topic_article_id?: string | null | undefined;
  shared_content_id?: string | null | undefined;
  status: string;
  created_at: string;
  started_at?: string | undefined;
  completed_at?: string | undefined;
  attempts: number;
  max_attempts: number;
  error_message?: string | undefined;
  result_data: any;
  slidetype: string;
  tone: string;
  audience_expertise: string;
  ai_provider: string;
  writing_style: string;
  title?: string | undefined;
  article_title?: string | undefined;
  article_url?: string | undefined;
  word_count?: number | null | undefined;
}

export interface MultiTenantStory {
  id: string;
  article_id?: string | null | undefined;
  topic_article_id?: string | null | undefined;
  headline: string;
  summary?: string | undefined;
  status: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  slides: any[];
  /** Slide text is still loading in the background (cards don't need it). */
  slides_pending?: boolean | undefined;
  slides_load_failed?: boolean | undefined;
  article_title: string;
  story_type: 'legacy' | 'multi_tenant';
  title?: string | undefined;
  url?: string | undefined;
  author?: string | undefined;
  publication_name?: string | null | undefined;
  word_count?: number | undefined;
  cover_illustration_url?: string | undefined;
  cover_illustration_prompt?: string | undefined;
  illustration_generated_at?: string | undefined;
  animated_illustration_url?: string | undefined;
  animation_suggestions?: string[] | null | undefined;
  slidetype?: string | undefined;
  tone?: string | undefined;
  writing_style?: string | undefined;
  audience_expertise?: string | undefined;
  is_teaser?: boolean | undefined;
  is_parliamentary?: boolean | undefined;
  scheduled_publish_at?: string | null | undefined;
  duplicate_of_story_id?: string | null | undefined;
  duplicate_similarity?: number | null | undefined;
  /** The original article's publication time; with created_at it decides the feed's display date. */
  article_published_at?: string | null | undefined;
}

export interface MultiTenantStats {
  articles: number;
  queueItems: number;
  stories: number;
  totalArticles?: number | undefined;
  pendingArticles?: number | undefined;
  processingQueue?: number | undefined;
  readyStories?: number | undefined;
}

const ARTICLES_PAGE_SIZE = 50;
const PUBLISHED_PAGE_SIZE = 250;

export const useMultiTenantTopicPipeline = (selectedTopicId: string | null) => {
  const { toast } = useToast();
  // Last-seen lists for this feed (in-app navigation): shown at once, refreshed behind.
  const [initialSnap] = useState(() => readDeskMemory(selectedTopicId));
  const [articles, setArticles] = useState<MultiTenantArticle[]>(() => (initialSnap?.articles as MultiTenantArticle[]) ?? []);
  const [queueItems, setQueueItems] = useState<MultiTenantQueueItem[]>(() => (initialSnap?.queueItems as MultiTenantQueueItem[]) ?? []);
  const [stories, setStories] = useState<MultiTenantStory[]>(() => (initialSnap?.stories as MultiTenantStory[]) ?? []);
  const [loading, setLoading] = useState(!initialSnap);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stats, setStats] = useState<MultiTenantStats>(() => (initialSnap?.stats as MultiTenantStats) ?? {
    articles: 0,
    queueItems: 0,
    stories: 0
  });

  // Pagination state for articles
  const [articlesPage, setArticlesPage] = useState(1);
  const [totalArticlesCount, setTotalArticlesCount] = useState<number | null>(initialSnap?.totalArticlesCount ?? null);
  const [hasMoreArticles, setHasMoreArticles] = useState(initialSnap?.hasMoreArticles ?? true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Pagination state for published stories (feeds can hold thousands)
  const [publishedLoadedCount, setPublishedLoadedCount] = useState(initialSnap?.publishedLoadedCount ?? 0);
  const [totalPublishedCount, setTotalPublishedCount] = useState<number | null>(null);
  const [hasMorePublished, setHasMorePublished] = useState(initialSnap?.hasMorePublished ?? false);
  const [loadingMorePublished, setLoadingMorePublished] = useState(false);

  // New content indicators for real-time updates
  const [newArrivals, setNewArrivals] = useState(false);
  const [newPublished, setNewPublished] = useState(false);

  // Cache for topic article associations to prevent redundant DB queries
  const topicArticleCacheRef = useRef<{
    topicArticleIds: Set<string>;
    sharedContentIds: Set<string>;
  }>({
    topicArticleIds: new Set(),
    sharedContentIds: new Set(),
  });

  // Debounce timer for real-time refreshes
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Tracks whether the realtime channel is live, so the 30s fallback poll can
  // stand down while realtime is doing the refreshing.
  const channelActiveRef = useRef(false);

  // Last known-good slide rows per story id, used when a slide fetch fails so
  // stories never render as if they had no content.
  const prevSlidesRef = useRef<Map<string, any[]>>(new Map());

  // Tombstones: ids removed optimistically that must not be resurrected by a
  // refresh that raced ahead of the server write. Expire after TOMBSTONE_TTL.
  const TOMBSTONE_TTL = 60_000;
  const removedArticlesRef = useRef<Map<string, number>>(new Map());
  const removedStoriesRef = useRef<Map<string, number>>(new Map());

  const pruneTombstones = (map: Map<string, number>) => {
    const now = Date.now();
    map.forEach((expiry, id) => {
      if (expiry <= now) map.delete(id);
    });
  };

  const tombstone = (map: Map<string, number>, ids: string | string[]) => {
    const now = Date.now();
    (Array.isArray(ids) ? ids : [ids]).forEach(id => map.set(id, now + TOMBSTONE_TTL));
  };

  const untombstone = (map: Map<string, number>, ids: string | string[]) => {
    (Array.isArray(ids) ? ids : [ids]).forEach(id => map.delete(id));
  };

  const filterTombstoned = <T extends { id: string }>(items: T[], map: Map<string, number>): T[] => {
    pruneTombstones(map);
    if (map.size === 0) return items;
    return items.filter(item => !map.has(item.id));
  };


  // Latest lists for realtime handlers, so the live channel isn't rebuilt on every refresh.
  const storiesRef = useRef(stories);
  storiesRef.current = stories;
  const queueItemsRef = useRef(queueItems);
  queueItemsRef.current = queueItems;

  // Previous counts to detect new content
  const previousCountsRef = useRef<{
    articles: number;
    stories: number;
  }>({ articles: 0, stories: 0 });

  // Import multi-tenant actions
  const {
    processingArticle,
    deletingArticles,
    animatingArticles, // New animation state
    approveMultiTenantArticle,
    deleteMultiTenantArticle,
    deleteMultipleMultiTenantArticles,
    cancelMultiTenantQueueItem,
    approveMultiTenantStory,
    rejectMultiTenantStory,
    returnStoryToReview
  } = useMultiTenantActions();

  // Each load gets a number; an older load that finishes late never overwrites a newer one.
  const loadGenRef = useRef(0);
  // True once lists are on screen (from the server or the last-seen snapshot),
  // so background refreshes never swap the Desk back to skeletons.
  const hasDataRef = useRef(false);

  const loadTopicContent = useCallback(async () => {
    if (!selectedTopicId) {
      setLoading(false);
      return;
    }

    const topicId = selectedTopicId;
    const gen = ++loadGenRef.current;
    const isCurrent = () => gen === loadGenRef.current;

    try {
      if (!hasDataRef.current) setLoading(true);

      // Fetch per status so a large backlog of published stories can never push
      // drafts (or vice versa) out of a single shared row window. This is the
      // single source of truth for the pipeline lists; the direct query is only
      // a fallback when the RPC fails — never merged additively with it.
      const STATUS_PAGE_SIZE: Record<string, number> = {
        draft: 100,
        ready: 100,
        published: PUBLISHED_PAGE_SIZE,
        archived: 100
      };
      const STATUSES = ['draft', 'ready', 'published', 'archived'];

      // ---- Round 1: everything independent, in parallel ----
      const [
        sessionResult,
        multiTenantArticlesResult,
        newCountResult,
        multiTenantQueueResult,
        trackedMPsResult,
        ...perStatusResults
      ] = await Promise.all([
        supabase.auth.getSession(),
        supabase.rpc('get_topic_articles_multi_tenant', {
          p_topic_id: topicId,
          p_status: null!, // all statuses; processed ones are filtered below
          p_limit: ARTICLES_PAGE_SIZE,
          p_offset: 0
        }),
        // Total of genuinely new arrivals, for the pagination display
        supabase
          .from('topic_articles')
          .select('id', { count: 'exact', head: true })
          .eq('topic_id', topicId)
          .eq('processing_status', 'new'),
        // Queue items for this feed (also used to hide articles already being written)
        supabase
          .from('content_generation_queue')
          .select(`
            id,
            topic_article_id,
            shared_content_id,
            status,
            created_at,
            started_at,
            completed_at,
            attempts,
            max_attempts,
            error_message,
            slidetype,
            tone,
            writing_style,
            topic_articles!inner(
              id, topic_id,
              shared_content:shared_article_content(title, url, word_count)
            )
          `)
          .eq('topic_articles.topic_id', topicId)
          .in('status', ['pending', 'processing'])
          .order('created_at', { ascending: false }),
        // Tracked MPs, to filter parliamentary stories
        supabase
          .from('topic_tracked_mps')
          .select('mp_name, constituency, mp_id')
          .eq('topic_id', topicId),
        ...STATUSES.map((status) =>
          supabase.rpc('get_admin_topic_stories', {
            p_topic_id: topicId,
            p_status: status,
            p_limit: STATUS_PAGE_SIZE[status] ?? 100,
            p_offset: 0
          })
        )
      ]);
      if (!isCurrent()) return;

      const userId = sessionResult.data.session?.user?.id ?? null;
      const trackedMPs = trackedMPsResult.data;

      if (multiTenantArticlesResult.error) {
        console.error('Error loading multi-tenant articles:', multiTenantArticlesResult.error);
      }

      // Deterministically exclude parliamentary items at topic_article level using import_metadata
      const isParliamentaryArticle = (item: any) => {
        const metadata = item.import_metadata || {};
        return (
          metadata.source === 'parliamentary_vote' ||
          metadata.parliamentary_vote === true ||
          metadata.source === 'parliamentary_weekly_roundup'
        );
      };

      const articleRows: any[] = multiTenantArticlesResult.data || [];
      const newArticleIds = articleRows.filter((item: any) => item.processing_status === 'new').map((item: any) => item.id);

      // ---- Stories (from round 1) ----
      const failedStatus = perStatusResults.find((r) => r.error);
      const rpcRows = perStatusResults.flatMap((r) => r.data || []);
      const publishedRowCount = perStatusResults[STATUSES.indexOf('published')]!.data?.length || 0;

      // Old stories slot back to their original publication date so legacy
      // items curated today don't dominate the top of the list.
      const byNewestCreated = (a: any, b: any) =>
        new Date(getDisplayDate(b.created_at, b.article_published_at)).getTime() -
        new Date(getDisplayDate(a.created_at, a.article_published_at)).getTime();

      let sortedStories: any[];

      if (!failedStatus?.error && rpcRows.length > 0) {
        sortedStories = [...rpcRows].sort(byNewestCreated);
      } else {
        if (failedStatus?.error) {
          console.error('Admin stories RPC unavailable; using direct owner-scoped fallback:', failedStatus.error);
        }
        // Owner-scoped by stories/topic_articles RLS.
        const { data: directTopicStories, error: directTopicStoriesError } = await supabase
          .from('stories')
          .select(`
            id,
            article_id,
            topic_article_id,
            title,
            status,
            is_published,
            is_parliamentary,
            created_at,
            updated_at,
            scheduled_publish_at,
            drip_queued_at,
            cover_illustration_url,
            cover_illustration_prompt,
            illustration_generated_at,
            animated_illustration_url,
            animation_suggestions,
            slide_type,
            tone,
            writing_style,
            audience_expertise,
            shared_content_id,
            slides(id, slide_number, content, word_count, alt_text, visual_prompt, links),
            topic_articles!inner(
              topic_id,
              shared_content:shared_article_content(title, url, author, word_count)
            )
          `)
          .eq('topic_articles.topic_id', topicId)
          .in('status', ['draft', 'ready', 'published'])
          .order('updated_at', { ascending: false })
          .limit(200);
        if (!isCurrent()) return;

        if (directTopicStoriesError) {
          console.warn('⚠️ Direct topic-story fallback also failed:', directTopicStoriesError);
        }

        sortedStories = (directTopicStories || []).map((s: any) => {
          const shared = s.topic_articles?.shared_content;
          const slides = (s.slides || []).sort((a: any, b: any) => a.slide_number - b.slide_number);
          return {
            id: s.id,
            article_id: s.article_id || null,
            topic_article_id: s.topic_article_id || null,
            title: s.title || shared?.title || 'Untitled',
            status: s.status,
            is_published: s.is_published,
            created_at: s.created_at,
            updated_at: s.updated_at,
            article_title: shared?.title || s.title || 'Untitled',
            article_url: shared?.url || null,
            article_author: shared?.author || null,
            word_count: shared?.word_count || null,
            slide_count: slides.length,
            slides,
            story_type: s.topic_article_id ? 'multi_tenant' : 'legacy',
            is_teaser: false,
            is_parliamentary: s.is_parliamentary || false,
            cover_illustration_url: s.cover_illustration_url,
            cover_illustration_prompt: s.cover_illustration_prompt,
            illustration_generated_at: s.illustration_generated_at,
            animated_illustration_url: s.animated_illustration_url,
            animation_suggestions: s.animation_suggestions || null,
            slide_type: s.slide_type,
            tone: s.tone,
            writing_style: s.writing_style,
            audience_expertise: s.audience_expertise,
            scheduled_publish_at: s.scheduled_publish_at || null,
          };
        }).sort(byNewestCreated);
      }

      // The MP lookup only covers the most recent stories.
      const MENTION_LOOKUP_LIMIT = 300;
      const storyIds = sortedStories.slice(0, MENTION_LOOKUP_LIMIT).map((story: any) => story.id);
      // Slide text loads for every listed story, waiting ones first.
      const slideIds = slidePrefetchIds(sortedStories);

      // ---- Round 2: lookups that need round 1's ids, in parallel ----
      const [publishedForPageResult, heldReasons, mentionsResult, ownModes] = await Promise.all([
        // Articles on this page that already became a published/ready story
        newArticleIds.length > 0
          ? supabase
              .from('stories')
              .select('topic_article_id')
              .in('status', ['published', 'ready'])
              .in('topic_article_id', newArticleIds)
          : Promise.resolve({ data: [] as { topic_article_id: string | null }[], error: null }),
        fetchHeldReasons(newArticleIds),
        // One query both identifies parliamentary stories and gives their MP
        storyIds.length > 0
          ? supabase
              .from('parliamentary_mentions')
              .select('story_id, mp_name, constituency')
              .in('story_id', storyIds)
          : Promise.resolve({ data: [] as { story_id: string; mp_name: string; constituency: string }[], error: null }),
        fetchOwnModes(newArticleIds),
      ]);
      if (!isCurrent()) return;

      const publishedMultiTenantIds = new Set((publishedForPageResult.data || []).map((s: any) => s.topic_article_id));
      const queuedMultiTenantIds = new Set(
        (multiTenantQueueResult.data || []).map((q: any) => q.topic_article_id).filter(Boolean)
      );

      // Process ONLY multi-tenant articles (including snippets) that are still available for processing
      const rawMultiTenantArticles = articleRows
        .filter((item: any) =>
          item.processing_status === 'new' &&
          !publishedMultiTenantIds.has(item.id) &&
          !queuedMultiTenantIds.has(item.id) &&
          !isParliamentaryArticle(item)
        )
        .map((item: any) => {
          const wordCount = item.word_count || 0;
          const isSnippet = wordCount > 0 && wordCount < 150;
          return {
            id: item.id,
            shared_content_id: item.shared_content_id,
            topic_id: topicId,
            source_id: item.source_id,
            regional_relevance_score: item.regional_relevance_score || 0,
            content_quality_score: item.content_quality_score || 0,
            import_metadata: item.import_metadata || {},
            originality_confidence: item.originality_confidence || 100,
            created_at: item.created_at,
            updated_at: item.updated_at,
            processing_status: item.processing_status,
            keyword_matches: item.keyword_matches || [],
            url: item.url,
            normalized_url: item.normalized_url || item.url,
            title: item.title,
            author: item.author,
            image_url: item.image_url,
            canonical_url: item.canonical_url,
            content_checksum: item.content_checksum,
            published_at: item.published_at,
            word_count: wordCount,
            language: item.language || 'en',
            source_domain: item.source_domain,
            last_seen_at: item.last_seen_at || item.updated_at,
            is_snippet: isSnippet,
            article_type: 'multi_tenant' as const,
            held_reason: heldReasons.get(item.id) ?? null,
            own_mode: ownModes.get(item.id) ?? null,
          };
        });

      // Deduplicate articles by normalized title and shared_content_id
      const seenTitles = new Set();
      const seenContentIds = new Set();
      const allArticles = rawMultiTenantArticles
        .filter(article => {
          const normalizedTitle = article.title.toLowerCase().trim();
          if (seenTitles.has(normalizedTitle)) return false;
          if (article.shared_content_id && seenContentIds.has(article.shared_content_id)) return false;
          seenTitles.add(normalizedTitle);
          if (article.shared_content_id) seenContentIds.add(article.shared_content_id);
          return true;
        })
        .sort((a, b) =>
          new Date(getDisplayDate(b.created_at, b.published_at)).getTime() -
          new Date(getDisplayDate(a.created_at, a.published_at)).getTime());

      // There is only more to fetch if the server actually filled this page.
      // The raw database count includes arrivals that are then hidden here
      // (already queued, duplicates, parliamentary, discarded), so counting
      // against it used to promise more arrivals that could never appear.
      const serverPageFull = articleRows.length === ARTICLES_PAGE_SIZE;
      const nextTotalArticlesCount = serverPageFull ? (newCountResult.count || 0) : allArticles.length;

      // ---- Queue items ----
      let queueItemsData: any[] = [];
      if (multiTenantQueueResult.error) {
        console.error('Error loading multi-tenant queue items:', multiTenantQueueResult.error);
      } else {
        queueItemsData = (multiTenantQueueResult.data || []).map((item: any) => {
          const title = item.topic_articles?.shared_content?.title || 'Unknown Title';
          return {
            id: item.id,
            article_id: item.article_id || null,
            topic_article_id: item.topic_article_id || null,
            shared_content_id: item.shared_content_id || null,
            status: item.status,
            created_at: item.created_at,
            started_at: item.started_at,
            completed_at: item.completed_at,
            attempts: item.attempts || 0,
            max_attempts: item.max_attempts || 3,
            error_message: item.error_message,
            result_data: item.result_data || {},
            slidetype: item.slidetype || 'tabloid',
            tone: item.tone || 'conversational',
            audience_expertise: item.audience_expertise || 'intermediate',
            ai_provider: item.ai_provider || 'deepseek',
            writing_style: item.writing_style || 'journalistic',
            title,
            article_title: title,
            article_url: item.topic_articles?.shared_content?.url || '',
            word_count: item.topic_articles?.shared_content?.word_count ?? null
          };
        }).sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      }

      // ---- Parliamentary filter: only stories naming a tracked MP stay ----
      const mentionsError = mentionsResult.error;
      if (mentionsError) {
        // Fail open: a failed filter query must never remove stories from the tab.
        console.error('Error loading parliamentary mentions for filtering; keeping all parliamentary stories:', mentionsError);
      }
      const storyMentionMap = new Map<string, any>(
        ((mentionsResult.data || []) as any[]).map((m) => [m.story_id, m])
      );
      const parliamentaryStoryIds = new Set(storyMentionMap.keys());
      const trackedMPSet = new Set(
        trackedMPs?.map(mp =>
          `${mp.mp_name.toLowerCase().trim()}|${mp.constituency.toLowerCase().trim()}`
        ) || []
      );
      const parliamentaryFilteredStories = sortedStories.filter((story: any) => {
        if (!parliamentaryStoryIds.has(story.id)) return true;
        if (mentionsError) return true;
        const mention = storyMentionMap.get(story.id);
        if (!mention || !mention.mp_name || !mention.constituency) return false;
        return trackedMPSet.has(`${mention.mp_name.toLowerCase().trim()}|${mention.constituency.toLowerCase().trim()}`);
      });

      // ---- Map to the Desk's story shape. Slide text comes in the background:
      // cards don't need it, so the lists appear first with the last-known slides.
      const prefetchIds = new Set(slideIds);
      const storiesData = parliamentaryFilteredStories.map((story: any) => {
        const inline = story.slides?.length ? story.slides : null;
        const known = inline || prevSlidesRef.current.get(story.id) || [];
        const pending = !inline && prefetchIds.has(story.id);
        return {
          id: story.id,
          article_id: story.article_id || null,
          topic_article_id: story.topic_article_id || null,
          headline: story.title || story.article_title || 'Untitled',
          summary: story.summary || '',
          status: story.status,
          is_published: story.is_published,
          created_at: story.created_at,
          updated_at: story.updated_at,
          slides: known,
          slides_load_failed: false,
          slides_pending: pending,
          slide_count: story.slide_count || known.length,
          article_title: story.article_title,
          story_type: story.story_type,
          title: story.title,
          url: story.article_url,
          source_url: story.article_url,
          author: story.article_author,
          publication_name: story.publication_name || null,
          word_count: story.word_count,
          cover_illustration_url: story.cover_illustration_url,
          cover_illustration_prompt: story.cover_illustration_prompt,
          illustration_generated_at: story.illustration_generated_at,
          animated_illustration_url: story.animated_illustration_url,
          animation_suggestions: story.animation_suggestions || null,
          slidetype: story.slide_type,
          tone: story.tone || '',
          writing_style: story.writing_style || '',
          audience_expertise: story.audience_expertise || '',
          is_teaser: story.is_teaser || false,
          is_parliamentary: parliamentaryStoryIds.has(story.id),
          scheduled_publish_at: story.scheduled_publish_at || null,
          article_published_at: story.article_published_at || null
        };
      });

      const nextStats: MultiTenantStats = {
        articles: allArticles.length,
        queueItems: queueItemsData.length,
        stories: storiesData.length,
        totalArticles: allArticles.length,
        pendingArticles: allArticles.length,
        processingQueue: queueItemsData.length,
        readyStories: storiesData.filter((s: any) => ['draft', 'ready'].includes(s.status)).length
      };

      // ---- Commit the lists ----
      setLoadError(multiTenantArticlesResult.error ? 'Some new arrivals could not be loaded. Showing what we have.' : null);

      const serverArticleIds = new Set(allArticles.map(a => a.id));
      pruneTombstones(removedArticlesRef.current);
      removedArticlesRef.current.forEach((_, id) => {
        if (!serverArticleIds.has(id)) removedArticlesRef.current.delete(id);
      });
      setArticles(filterTombstoned(allArticles, removedArticlesRef.current));
      setTotalArticlesCount(nextTotalArticlesCount);
      setArticlesPage(1);
      setHasMoreArticles(serverPageFull);
      setQueueItems(queueItemsData);

      const serverStoryIds = new Set(storiesData.map((s: any) => s.id));
      pruneTombstones(removedStoriesRef.current);
      removedStoriesRef.current.forEach((_, id) => {
        if (!serverStoryIds.has(id)) removedStoriesRef.current.delete(id);
      });
      setStories(filterTombstoned(storiesData as any, removedStoriesRef.current) as any);
      setPublishedLoadedCount(publishedRowCount);
      setHasMorePublished(publishedRowCount >= PUBLISHED_PAGE_SIZE);
      setStats(nextStats);
      hasDataRef.current = true;
      setLoading(false);

      // Detect new arrivals / newly published stories for the visual indicators
      if (previousCountsRef.current.articles > 0 && allArticles.length > previousCountsRef.current.articles) {
        setNewArrivals(true);
        setTimeout(() => setNewArrivals(false), 5000);
      }
      previousCountsRef.current.articles = allArticles.length;
      const publishedStories = storiesData.filter((s: any) => s.is_published && ['ready', 'published'].includes(s.status));
      if (previousCountsRef.current.stories > 0 && publishedStories.length > previousCountsRef.current.stories) {
        setNewPublished(true);
        setTimeout(() => setNewPublished(false), 5000);
      }
      previousCountsRef.current.stories = publishedStories.length;

      topicArticleCacheRef.current = {
        topicArticleIds: new Set(allArticles.map(article => article.id)),
        sharedContentIds: new Set(
          allArticles
            .map(article => article.shared_content_id)
            .filter((id): id is string => typeof id === "string" && id.length > 0)
        ),
      };

      const snapshotBase = {
        articles: allArticles,
        queueItems: queueItemsData,
        stats: nextStats,
        totalArticlesCount: nextTotalArticlesCount,
        hasMoreArticles: serverPageFull,
        publishedLoadedCount: publishedRowCount,
        hasMorePublished: publishedRowCount >= PUBLISHED_PAGE_SIZE,
      };
      writeDeskSnapshot(topicId, { ...snapshotBase, stories: storiesData, savedAt: Date.now() }, userId);

      // ---- Round 3 (background): slide text for the newest stories ----
      const needSlides = storiesData.filter((s: any) => s.slides_pending).map((s: any) => s.id);
      if (needSlides.length === 0) return;

      // Owner/admin RPC avoids evaluating the many permissive RLS policies on
      // slides per row. PostgREST caps responses at 1000 rows, so the direct
      // fallback pages through each chunk.
      const CHUNK = 60;
      const PAGE = 1000;
      let slidesHadError = false;
      const chunks: string[][] = [];
      for (let i = 0; i < needSlides.length; i += CHUNK) chunks.push(needSlides.slice(i, i + CHUNK));
      const chunkResults = await Promise.all(chunks.map(async (chunkIds) => {
        const { data: rpcSlides, error: rpcError } = await supabase
          .rpc('get_admin_slides_for_stories', { p_story_ids: chunkIds });
        if (!rpcError && rpcSlides) return rpcSlides as any[];
        if (rpcError) console.warn('Slides RPC unavailable, falling back to direct query:', rpcError.message);
        let rows: any[] = [];
        let offset = 0;
        // eslint-disable-next-line no-constant-condition
        while (true) {
          const { data: slidesResult, error: slidesError } = await supabase
            .from('slides')
            .select('*')
            .in('story_id', chunkIds)
            .order('slide_number')
            .range(offset, offset + PAGE - 1);
          if (slidesError) {
            console.error('Error loading slides:', slidesError);
            slidesHadError = true;
            break;
          }
          const page = slidesResult || [];
          rows = rows.concat(page);
          if (page.length < PAGE) break;
          offset += PAGE;
        }
        return rows;
      }));
      if (!isCurrent()) return;

      const slidesByStory = new Map<string, any[]>();
      for (const slide of chunkResults.flat()) {
        const list = slidesByStory.get(slide.story_id);
        if (list) list.push(slide); else slidesByStory.set(slide.story_id, [slide]);
      }
      slidesByStory.forEach((list) => list.sort((a: any, b: any) => (a.slide_number ?? 0) - (b.slide_number ?? 0)));

      const withSlides = (s: any) => {
        if (!s.slides_pending) return s;
        const fetched = slidesByStory.get(s.id);
        if (fetched && fetched.length > 0) return { ...s, slides: fetched, slides_pending: false, slides_load_failed: false };
        // Fetch failed: keep the last good slides rather than rendering none.
        const failed = slidesHadError && (s.slide_count || 0) > 0;
        return { ...s, slides: failed ? s.slides : [], slides_pending: false, slides_load_failed: failed && s.slides.length > 0 };
      };
      const finalStories = storiesData.map(withSlides);
      setStories(prev => prev.map(withSlides));

      // Remember the latest good slides per story for fail-safe re-renders
      prevSlidesRef.current.clear();
      for (const s of finalStories) {
        if (s.slides.length > 0) prevSlidesRef.current.set(s.id, s.slides);
      }
      writeDeskSnapshot(topicId, { ...snapshotBase, stories: finalStories, savedAt: Date.now() }, userId);
    } catch (error) {
      console.error('Error loading topic content:', error);
      if (isCurrent()) setLoadError('Couldn\'t fully refresh the pipeline. Showing the last good data.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [selectedTopicId]);

  // Migration functions
  const testMigration = useCallback(async () => {
    if (!selectedTopicId) return null;

    const { data: legacyCount } = await supabase
      .from('articles')
      .select('id', { count: 'exact' })
      .eq('topic_id', selectedTopicId);

    const { data: multiTenantCount } = await supabase
      .from('topic_articles')
      .select('id', { count: 'exact' })
      .eq('topic_id', selectedTopicId);

    return {
      legacy: legacyCount?.length || 0,
      multiTenant: multiTenantCount?.length || 0
    };
  }, [selectedTopicId]);

  const migrateTopicArticles = useCallback(async () => {
    if (!selectedTopicId) return;

    try {
      const { data, error } = await supabase.rpc('migrate_articles_to_multi_tenant', {
        p_limit: 1000
      });

      if (error) throw error;

      toast({
        title: "Migration completed",
        description: `Successfully migrated ${data || 0} articles to multi-tenant system`,
      });

      await loadTopicContent();
    } catch (error) {
      console.error('Migration failed:', error);
      toast({
        title: "Migration failed",
        description: "Failed to migrate articles to multi-tenant system",
        variant: "destructive",
      });
    }
  }, [selectedTopicId, loadTopicContent, toast]);

  // Non-blocking, coalesced refresh so optimistic UI updates never wait on a full refetch
  const scheduleRefresh = useCallback((delay = 350) => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      loadTopicContent();
    }, delay);
  }, [loadTopicContent]);

  // Action handlers with proper callbacks
  const handleMultiTenantApprove = useCallback(async (
    article: MultiTenantArticle,
    slideType: 'feed' | 'short' | 'tabloid' | 'indepth' | 'extensive' = 'feed',
    tone: 'formal' | 'conversational' | 'engaging' | 'satirical' | 'rhyming_couplet' = 'conversational',
    writingStyle: 'journalistic' | 'educational' | 'listicle' | 'story_driven' = 'journalistic',
    generateIllustration: boolean = true
  ) => {
    // Auto-detect snippets and default to 'short' (3 slides) for better experience
    const finalSlideType = slideType;

    // Optimistically hide the article from Arrivals immediately (exit animation handled by the list)
    tombstone(removedArticlesRef.current, article.id);
    setArticles(prev => prev.filter(a => a.id !== article.id));

    try {
      if (article.article_type === 'legacy') {
        // Handle legacy article approval
        const { error } = await supabase.rpc('approve_article_for_generation', {
          article_uuid: article.id
        });
        if (error) throw error;
      } else {
        // Handle multi-tenant article approval
        await approveMultiTenantArticle(article, finalSlideType, tone, writingStyle, generateIllustration);
      }
    } catch (error) {
      // Restore the card if the approval failed
      untombstone(removedArticlesRef.current, article.id);
      setArticles(prev => (prev.some(a => a.id === article.id) ? prev : [article, ...prev]));
      scheduleRefresh(0);
      throw error;
    }

    // Reload in the background to surface the new queue item
    scheduleRefresh();
  }, [approveMultiTenantArticle, scheduleRefresh]);

  const handleMultiTenantDelete = useCallback(async (articleId: string, articleTitle: string) => {
    // Find the article to determine its type
    const article = articles.find(a => a.id === articleId);
    if (!article) return;

    // Optimistic removal — the list plays the exit animation
    tombstone(removedArticlesRef.current, articleId);
    setArticles(prev => prev.filter(a => a.id !== articleId));

    if (article.article_type === 'legacy') {
      // Handle legacy article deletion
      const { error } = await supabase
        .from('articles')
        .update({ processing_status: 'discarded' })
        .eq('id', articleId);

      if (error) {
        console.error('Error deleting legacy article:', error);
        untombstone(removedArticlesRef.current, articleId);
        setArticles(prev => (prev.some(a => a.id === articleId) ? prev : [article, ...prev]));
        toast({
          title: "Error",
          description: "Failed to delete article",
          variant: "destructive"
        });
        return;
      }
    } else {
      // Handle multi-tenant article deletion
      try {
        await deleteMultiTenantArticle(articleId, articleTitle);
      } catch (error) {
        untombstone(removedArticlesRef.current, articleId);
        setArticles(prev => (prev.some(a => a.id === articleId) ? prev : [article, ...prev]));
        throw error;
      }
    }

    scheduleRefresh();
  }, [articles, deleteMultiTenantArticle, scheduleRefresh, toast]);

  const handleMultiTenantBulkDelete = useCallback(async (articleIds: string[]) => {
    // Split into legacy vs multi-tenant
    const legacyIds = articles.filter(a => articleIds.includes(a.id) && a.article_type === 'legacy').map(a => a.id);
    const multiTenantIds = articleIds.filter(id => !legacyIds.includes(id));

    const idSet = new Set(articleIds);
    tombstone(removedArticlesRef.current, articleIds);
    setArticles(prev => prev.filter(a => !idSet.has(a.id)));

    if (legacyIds.length > 0) {
      const { error: legacyError } = await supabase
        .from('articles')
        .update({ processing_status: 'discarded' })
        .in('id', legacyIds);
      if (legacyError) {
        console.error('Error discarding legacy articles:', legacyError);
        untombstone(removedArticlesRef.current, legacyIds);
      }
    }

    if (multiTenantIds.length > 0) {
      try {
        await deleteMultipleMultiTenantArticles(multiTenantIds);
      } catch (error) {
        untombstone(removedArticlesRef.current, multiTenantIds);
        throw error;
      }
    }

    scheduleRefresh();
  }, [articles, deleteMultipleMultiTenantArticles, scheduleRefresh]);

  const handleMultiTenantCancelQueue = useCallback(async (queueId: string) => {
    setQueueItems(prev => prev.filter(q => q.id !== queueId));
    await cancelMultiTenantQueueItem(queueId);
    scheduleRefresh();
  }, [cancelMultiTenantQueueItem, scheduleRefresh]);

  /** Own articles: "as written" publishes the owner's own words with no writer; "summarise" uses the normal writer, no new picture. */
  const handlePublishOwn = useCallback(async (article: MultiTenantArticle, mode: 'as_written' | 'summarise') => {
    if (mode === 'summarise') {
      if (article.own_mode !== 'summarise') {
        const { error } = await supabase.from('topic_articles').update({ own_mode: 'summarise' }).eq('id', article.id);
        if (error) throw error;
      }
      return handleMultiTenantApprove({ ...article, own_mode: 'summarise' }, 'feed', undefined, undefined, false);
    }
    tombstone(removedArticlesRef.current, article.id);
    setArticles(prev => prev.filter(a => a.id !== article.id));
    const { error } = await supabase.rpc('publish_own_as_written' as any, { p_topic_article_id: article.id } as any);
    if (error) {
      untombstone(removedArticlesRef.current, article.id);
      setArticles(prev => (prev.some(a => a.id === article.id) ? prev : [article, ...prev]));
      scheduleRefresh(0);
      throw error;
    }
    scheduleRefresh();
  }, [handleMultiTenantApprove, scheduleRefresh]);

  const handleMultiTenantApproveStory = useCallback(async (storyId: string) => {
    // The story survives approval (its status changes), so patch it locally
    // instead of tombstoning — list filters handle moving it between sections.
    let snapshot: MultiTenantStory | undefined;
    setStories(prev => {
      snapshot = prev.find(s => s.id === storyId);
      return prev.map(s =>
        s.id === storyId ? { ...s, status: 'ready', is_published: false } as MultiTenantStory : s
      );
    });
    try {
      await approveMultiTenantStory(storyId, selectedTopicId!);
    } catch (error) {
      if (snapshot) {
        setStories(prev => prev.map(s => (s.id === storyId ? snapshot! : s)));
      }
      scheduleRefresh(0);
      throw error;
    }
    scheduleRefresh();
  }, [approveMultiTenantStory, selectedTopicId, scheduleRefresh]);

  const removeStoryOptimistically = useCallback(async (storyId: string, action: (id: string) => Promise<void>) => {
    // Rejection deletes the story, so tombstone it against racing refreshes
    let snapshot: MultiTenantStory | undefined;
    tombstone(removedStoriesRef.current, storyId);
    setStories(prev => {
      snapshot = prev.find(s => s.id === storyId);
      return prev.filter(s => s.id !== storyId);
    });
    try {
      await action(storyId);
    } catch (error) {
      untombstone(removedStoriesRef.current, storyId);
      if (snapshot) {
        setStories(prev => (prev.some(s => s.id === storyId) ? prev : [snapshot!, ...prev]));
      }
      scheduleRefresh(0);
      throw error;
    }
    scheduleRefresh();
  }, [scheduleRefresh]);

  const handleMultiTenantRejectStory = useCallback(
    (storyId: string) => removeStoryOptimistically(storyId, rejectMultiTenantStory),
    [removeStoryOptimistically, rejectMultiTenantStory]
  );

  const handleMultiTenantReturnStory = useCallback(
    (storyId: string) => removeStoryOptimistically(storyId, returnStoryToReview),
    [removeStoryOptimistically, returnStoryToReview]
  );


  const markArticleAsDiscarded = useCallback(async (articleId: string) => {
    if (!selectedTopicId) return;
    
    try {
      const { error } = await supabase
        .from('topic_articles')
        .update({ processing_status: 'discarded' })
        .eq('id', articleId);
      
      if (error) throw error;
      
      toast({
        title: "Article discarded",
        description: "Article has been marked as discarded",
      });
      await loadTopicContent();
    } catch (error) {
      console.error('Error marking article as discarded:', error);
      toast({
        title: "Error",
        description: "Failed to discard article",
        variant: "destructive",
      });
    }
  }, [selectedTopicId, loadTopicContent, toast]);

  const promoteTopicArticle = useCallback(async (topicArticleId: string) => {
    if (!selectedTopicId) return;
    
    try {
      const { data, error } = await supabase.functions.invoke('promote-topic-article', {
        body: { topicArticleId }
      });
      
      if (error) throw error;
      if (!data.success) throw new Error(data.error);
      
      toast({
        title: "Article promoted",
        description: `Article "${data.title}" promoted to published queue`,
      });
      await loadTopicContent();
    } catch (error) {
      console.error('Error promoting article:', error);
      toast({
        title: "Promotion failed",
        description: "Failed to promote article to published queue",
        variant: "destructive",
      });
    }
  }, [selectedTopicId, loadTopicContent, toast]);

  // Smart topic ownership checker with caching
  const isTopicArticleForSelectedTopic = useCallback(async (
    topicArticleId?: string | null | undefined,
    sharedContentId?: string | null | undefined
  ) => {
    if (!selectedTopicId) return false;

    if (topicArticleId) {
      // Check cache first
      if (
        topicArticleCacheRef.current.topicArticleIds.has(topicArticleId) ||
        storiesRef.current.some(story => story.topic_article_id === topicArticleId) ||
        queueItemsRef.current.some(item => item.topic_article_id === topicArticleId)
      ) {
        return true;
      }

      // Fallback to database query
      const { data, error } = await supabase
        .from('topic_articles')
        .select('topic_id')
        .eq('id', topicArticleId)
        .limit(1);

      if (error) {
        console.error("Error checking topic article association:", error);
        return false;
      }

      const belongs = !!(data && data.length > 0 && data[0]?.topic_id === selectedTopicId);

      if (belongs) {
        topicArticleCacheRef.current.topicArticleIds.add(topicArticleId);
      }

      return belongs;
    }

    if (sharedContentId) {
      // Check cache for shared content
      if (topicArticleCacheRef.current.sharedContentIds.has(sharedContentId)) {
        return true;
      }

      const { data, error } = await supabase
        .from('topic_articles')
        .select('id')
        .eq('shared_content_id', sharedContentId)
        .eq('topic_id', selectedTopicId)
        .limit(1);

      if (error) {
        console.error("Error checking shared content association:", error);
        return false;
      }

      const belongs = !!(data && data.length > 0);

      if (belongs) {
        topicArticleCacheRef.current.sharedContentIds.add(sharedContentId);
      }

      return belongs;
    }

    return false;
  }, [selectedTopicId]);

  // Story ownership checker
  const doesStoryBelongToTopic = useCallback(async (storyRecord: any) => {
    if (!storyRecord) return false;

    // Check multi-tenant articles
    if (storyRecord.topic_article_id || storyRecord.shared_content_id) {
      return isTopicArticleForSelectedTopic(storyRecord.topic_article_id, storyRecord.shared_content_id);
    }

    // Check legacy articles
    if (storyRecord.article_id) {
      if (storiesRef.current.some(story => story.article_id === storyRecord.article_id)) {
        return true;
      }

      const { data, error } = await supabase
        .from('articles')
        .select('topic_id')
        .eq('id', storyRecord.article_id)
        .limit(1);

      if (error) {
        console.error("Error checking legacy article association:", error);
        return false;
      }

      return !!(data && data.length > 0 && data[0]?.topic_id === selectedTopicId);
    }

    return false;
  }, [isTopicArticleForSelectedTopic, selectedTopicId]);

  // Load content when topic changes
  useEffect(() => {
    // Clear cache when topic changes to prevent stale IDs
    topicArticleCacheRef.current = {
      topicArticleIds: new Set(),
      sharedContentIds: new Set(),
    };
    removedArticlesRef.current.clear();
    removedStoriesRef.current.clear();

    // Show this feed's last-seen lists at once (or start empty), then refresh behind them.
    const snap = readDeskMemory(selectedTopicId);
    const applySnap = (sn: NonNullable<typeof snap>) => {
      setArticles(sn.articles as MultiTenantArticle[]);
      setQueueItems(sn.queueItems as MultiTenantQueueItem[]);
      setStories(sn.stories as MultiTenantStory[]);
      setStats(sn.stats as MultiTenantStats);
      setTotalArticlesCount(sn.totalArticlesCount);
      setHasMoreArticles(sn.hasMoreArticles);
      setPublishedLoadedCount(sn.publishedLoadedCount);
      setHasMorePublished(sn.hasMorePublished);
      setArticlesPage(1);
      prevSlidesRef.current = new Map(
        (sn.stories as MultiTenantStory[]).filter(s => s.slides?.length).map(s => [s.id, s.slides])
      );
      previousCountsRef.current = {
        articles: sn.articles.length,
        stories: (sn.stories as MultiTenantStory[]).filter(s => s.is_published && ['ready', 'published'].includes(s.status)).length,
      };
      hasDataRef.current = true;
      setLoading(false);
    };
    if (snap) {
      applySnap(snap);
    } else {
      hasDataRef.current = false;
      prevSlidesRef.current = new Map();
      previousCountsRef.current = { articles: 0, stories: 0 };
      setArticles([]);
      setQueueItems([]);
      setStories([]);
      setLoading(Boolean(selectedTopicId));
      // Full reload in the same tab: the account's own same-tab copy, if the server hasn't answered yet.
      if (selectedTopicId) {
        const topicAtStart = selectedTopicId;
        void supabase.auth.getSession().then(({ data }) => {
          const uid = data.session?.user?.id;
          if (!uid || hasDataRef.current || topicAtStart !== selectedTopicId) return;
          const stored = readDeskStored(topicAtStart, uid);
          if (stored && !hasDataRef.current) applySnap(stored);
        });
      }
    }

    
    if (selectedTopicId) {
      loadTopicContent();
    }
  }, [selectedTopicId, loadTopicContent]);

  // Real-time subscriptions with smart topic filtering
  useEffect(() => {
    if (!selectedTopicId) return;

    console.log('🔄 Setting up real-time subscriptions for topic:', selectedTopicId);

    const channel = supabase
      .channel(`multi-tenant-topic-changes-${selectedTopicId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'topic_articles',
          filter: `topic_id=eq.${selectedTopicId}`
        },
        async (payload) => {
          console.log('🔄 Topic article change detected, refreshing arrivals...', payload);
          
          // Debounced refresh
          if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
          }
          debounceTimerRef.current = setTimeout(() => {
            loadTopicContent();
          }, 300);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'stories',
          filter: `topic_article_id=not.is.null` // Only listen to multi-tenant stories
        },
        async (payload) => {
          console.log('🔄 Story change detected, checking if for this topic...', payload);
          const storyRecord = (payload.new || payload.old) as any;

          // Optimistic check: if story is already in our list, it belongs to us
          if (storyRecord.id && storiesRef.current.some(s => s.id === storyRecord.id)) {
            console.log('✅ Story already in topic list (optimistic), refreshing...');
            
            // Debounced refresh
            if (debounceTimerRef.current) {
              clearTimeout(debounceTimerRef.current);
            }
            debounceTimerRef.current = setTimeout(() => {
              loadTopicContent();
            }, 300);
            return;
          }

          // Otherwise do full async check
          if (await doesStoryBelongToTopic(storyRecord)) {
            console.log('✅ Story belongs to this topic (verified), refreshing story lists...');
            
            // Debounced refresh
            if (debounceTimerRef.current) {
              clearTimeout(debounceTimerRef.current);
            }
            debounceTimerRef.current = setTimeout(() => {
              loadTopicContent();
            }, 300);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'slides'
        },
        async (payload) => {
          const slide = (payload.new || payload.old) as any;
          const existingStory = storiesRef.current.find(s => s.id === slide?.story_id);

          if (existingStory) {
            console.log('🔄 Slide change for story in this topic, refreshing...', payload);
            
            // Debounced refresh
            if (debounceTimerRef.current) {
              clearTimeout(debounceTimerRef.current);
            }
            debounceTimerRef.current = setTimeout(() => {
              loadTopicContent();
            }, 300);
            return;
          }

          if (slide?.story_id) {
            const { data, error } = await supabase
              .from('stories')
              .select('id, topic_article_id, shared_content_id, article_id')
              .eq('id', slide.story_id)
              .limit(1);

            if (!error && data && data.length > 0) {
              if (await doesStoryBelongToTopic(data[0])) {
                console.log('✅ Slide belongs to a story for this topic, refreshing...');
                
                // Debounced refresh
                if (debounceTimerRef.current) {
                  clearTimeout(debounceTimerRef.current);
                }
                debounceTimerRef.current = setTimeout(() => {
                  loadTopicContent();
                }, 300);
              }
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'content_generation_queue'
        },
        async (payload) => {
          console.log('🔄 Queue item change detected, checking if for this topic...', payload);
          const queueItem = (payload.new || payload.old) as any;

          if (
            await isTopicArticleForSelectedTopic(
              queueItem?.topic_article_id,
              queueItem?.shared_content_id
            )
          ) {
            console.log('✅ Queue item belongs to this topic, refreshing processing queue...');
            
            // Debounced refresh
            if (debounceTimerRef.current) {
              clearTimeout(debounceTimerRef.current);
            }
            debounceTimerRef.current = setTimeout(() => {
              loadTopicContent();
            }, 300);
          }
        }
      )
      .subscribe((status) => {
        console.log('🔄 Real-time subscription status:', status);
        // The 30s fallback poll stands down while the live channel is healthy.
        channelActiveRef.current = status === 'SUBSCRIBED';
      });

    return () => {
      supabase.removeChannel(channel);
      // Clean up debounce timer
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [
    selectedTopicId,
    loadTopicContent,
    doesStoryBelongToTopic,
    isTopicArticleForSelectedTopic
  ]);

  // Fallback polling as safety net (every 30 seconds) — skipped while the live
  // subscription is connected or the dashboard tab is in the background, so the
  // pipeline doesn't churn (and surface errors) when nobody is watching.
  useEffect(() => {
    if (!selectedTopicId) return;

    const pollInterval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (channelActiveRef.current) return;
      console.log('🔄 Fallback poll refresh');
      loadTopicContent();
    }, 30000);

    return () => clearInterval(pollInterval);
  }, [selectedTopicId, loadTopicContent]);

  // Load more articles (pagination)
  const loadMoreArticles = useCallback(async () => {
    if (!selectedTopicId || loadingMore || !hasMoreArticles) return;
    
    setLoadingMore(true);
    try {
      const nextPage = articlesPage + 1;
      const offset = (nextPage - 1) * ARTICLES_PAGE_SIZE;
      
      const result = await supabase.rpc('get_topic_articles_multi_tenant', {
        p_topic_id: selectedTopicId,
        p_status: null!,
        p_limit: ARTICLES_PAGE_SIZE,
        p_offset: offset
      });
      
      if (result.error) {
        console.error('Error loading more articles:', result.error);
        return;
      }
      
      const newIds = (result.data || []).filter((item: any) => item.processing_status === 'new').map((item: any) => item.id);
      const [heldReasons, ownModes] = await Promise.all([fetchHeldReasons(newIds), fetchOwnModes(newIds)]);
      // Process and append new articles
      const newArticles = (result.data || [])
        .filter((item: any) => item.processing_status === 'new')
        .map((item: any) => ({
          id: item.id,
          shared_content_id: item.shared_content_id,
          topic_id: selectedTopicId,
          source_id: item.source_id,
          regional_relevance_score: item.regional_relevance_score || 0,
          content_quality_score: item.content_quality_score || 0,
          import_metadata: item.import_metadata || {},
          originality_confidence: item.originality_confidence || 100,
          created_at: item.created_at,
          updated_at: item.updated_at,
          processing_status: item.processing_status,
          keyword_matches: item.keyword_matches || [],
           url: item.url,
           normalized_url: item.normalized_url || item.url,
           title: item.title,
           author: item.author,
           image_url: item.image_url,
           canonical_url: item.canonical_url,
           content_checksum: item.content_checksum,
           published_at: item.published_at,
           word_count: item.word_count || 0,
           language: item.language || 'en',
          source_domain: item.source_domain,
          last_seen_at: item.last_seen_at || item.updated_at,
          is_snippet: (item.word_count || 0) > 0 && (item.word_count || 0) < 150,
          article_type: 'multi_tenant' as const,
          held_reason: heldReasons.get(item.id) ?? null,
          own_mode: ownModes.get(item.id) ?? null,
        }));
      
      // Deduplicate against existing articles
      const existingIds = new Set(articles.map(a => a.id));
      const uniqueNewArticles = newArticles.filter(a => !existingIds.has(a.id));
      
      setArticles(prev => [...prev, ...filterTombstoned(uniqueNewArticles, removedArticlesRef.current)]);
      setArticlesPage(nextPage);
      const serverPageFull = (result.data || []).length === ARTICLES_PAGE_SIZE;
      setHasMoreArticles(serverPageFull);
      if (!serverPageFull) {
        setTotalArticlesCount(articles.length + uniqueNewArticles.length);
      }
      
      console.log('📄 Loaded more articles:', {
        page: nextPage,
        newCount: uniqueNewArticles.length,
        totalNow: articles.length + uniqueNewArticles.length
      });
    } finally {
      setLoadingMore(false);
    }
  }, [selectedTopicId, articlesPage, loadingMore, hasMoreArticles, articles]);

  // Exact published total so the tab can state how many stories exist, not just
  // how many are currently loaded.
  useEffect(() => {
    if (!selectedTopicId) {
      setTotalPublishedCount(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { count, error } = await supabase
        .from('stories')
        .select('id, topic_articles!inner(topic_id)', { count: 'exact', head: true })
        .eq('topic_articles.topic_id', selectedTopicId)
        .eq('status', 'published');
      if (!cancelled && !error && typeof count === 'number') setTotalPublishedCount(count);
    })();
    return () => { cancelled = true; };
  }, [selectedTopicId]);

  // Load an older page of published stories on demand.
  const loadMorePublished = useCallback(async () => {
    if (!selectedTopicId || loadingMorePublished || !hasMorePublished) return;
    setLoadingMorePublished(true);
    try {
      const { data, error } = await supabase.rpc('get_admin_topic_stories', {
        p_topic_id: selectedTopicId,
        p_status: 'published',
        p_limit: PUBLISHED_PAGE_SIZE,
        p_offset: publishedLoadedCount
      });

      if (error) {
        console.error('Failed to load more published stories:', error);
        return;
      }

      const rows = data || [];
      const newIds = rows.map((r: any) => r.id);

      // Fetch slide text for the new page so expanding a story still works.
      let newSlides: any[] = [];
      if (newIds.length > 0) {
        const CHUNK = 60;
        for (let i = 0; i < newIds.length; i += CHUNK) {
          const { data: slideRows } = await supabase
            .rpc('get_admin_slides_for_stories', { p_story_ids: newIds.slice(i, i + CHUNK) });
          if (slideRows) newSlides = newSlides.concat(slideRows);
        }
      }

      const mapped = rows.map((story: any) => {
        const slides = newSlides
          .filter((s: any) => s.story_id === story.id)
          .sort((a: any, b: any) => a.slide_number - b.slide_number);
        return {
          id: story.id,
          article_id: story.article_id || null,
          topic_article_id: story.topic_article_id || null,
          headline: story.title || story.article_title || 'Untitled',
          summary: '',
          status: story.status,
          is_published: story.is_published,
          created_at: story.created_at,
          updated_at: story.updated_at,
          slides,
          slides_load_failed: false,
          slide_count: story.slide_count || slides.length,
          article_title: story.article_title,
          story_type: story.story_type,
          title: story.title,
          url: story.article_url,
          source_url: story.article_url,
          author: story.article_author,
          publication_name: null,
          word_count: null,
          cover_illustration_url: story.cover_illustration_url,
          cover_illustration_prompt: story.cover_illustration_prompt,
          illustration_generated_at: story.illustration_generated_at,
          animated_illustration_url: story.animated_illustration_url,
          animation_suggestions: story.animation_suggestions || null,
          slidetype: story.slide_type,
          tone: story.tone || '',
          writing_style: story.writing_style || '',
          audience_expertise: story.audience_expertise || '',
          is_teaser: false,
          is_parliamentary: false,
          scheduled_publish_at: story.scheduled_publish_at || null,
          article_published_at: story.article_published_at || null
        } as any;
      });

      setStories(prev => {
        const seen = new Set(prev.map(s => s.id));
        return [...prev, ...mapped.filter((s: any) => !seen.has(s.id))];
      });
      setPublishedLoadedCount(prev => prev + rows.length);
      setHasMorePublished(rows.length >= PUBLISHED_PAGE_SIZE);
    } finally {
      setLoadingMorePublished(false);
    }
  }, [selectedTopicId, loadingMorePublished, hasMorePublished, publishedLoadedCount]);

  // Compute duplicate groups from articles
  const duplicateMap = useMemo(() => detectDuplicateGroups(articles), [articles]);

  return {
    // Data
    articles,
    queueItems,
    stories,
    stats,
    duplicateMap,
    
    // Loading states
    loading,
    loadError,
    loadingMore,
    
    // Pagination
    hasMoreArticles,
    totalArticlesCount,
    loadMoreArticles,
    hasMorePublished,
    totalPublishedCount,
    loadingMorePublished,
    loadMorePublished,
    
    // New content indicators
    newArrivals,
    newPublished,
    clearNewArrivals: () => setNewArrivals(false),
    clearNewPublished: () => setNewPublished(false),
    
    // Functions
    loadTopicContent,
    testMigration,
    migrateTopicArticles,
    setArticles,
    setQueueItems,
    setStories,
    setStats,
    
    // Multi-tenant actions
    handleMultiTenantApprove,
    handlePublishOwn,
    handleMultiTenantDelete,
    handleMultiTenantBulkDelete,
    handleMultiTenantCancelQueue,
    handleMultiTenantApproveStory,
    handleMultiTenantRejectStory,
    handleMultiTenantReturnStory,
    markArticleAsDiscarded,
    promoteTopicArticle,
    
    // Multi-tenant action states from useMultiTenantActions
    processingArticle,
    deletingArticles,
    animatingArticles // New animation state
  };
};