import { useMatch } from "@tanstack/react-router";
import type { FeedFirstScreen } from "@/lib/feedFirstScreen";
import { opt } from "@/lib/optionalProps";
import React, { Suspense } from "react";
import { useParams } from "@/lib/router-compat";
import { useEffect, useRef, useCallback, useState, useMemo } from "react";
import { format } from "date-fns";
import StoryCarousel from "@/components/StoryCarousel";
import { EndOfFeedCTA } from "@/components/EndOfFeedCTA";
import { Skeleton } from "@/components/ui/skeleton";
import { useSentimentCards } from "@/hooks/useSentimentCards";
import { useHybridTopicFeedWithKeywords } from "@/hooks/useHybridTopicFeedWithKeywords";
import { whatsOnPositions, eventCardMode, eventsLedRun, newsSlotsWithin, eventSetAtSlot } from "@/lib/feedCardPositions";
import { resolveStoryCoverStyle } from "@/lib/storyCoverStyle";
import { feedSurfaceStyles, livePillTone } from "@/lib/feedSurfaces";
import { WhatsOnCard } from "@/components/events/WhatsOnCard";
import { groupArt } from "@/lib/eventGroupLook";
import { EventCard } from "@/components/events/EventCard";
import { FeedViewToggle } from "@/components/feed/FeedViewToggle";
import { effectiveFeedView, showFeedViewToggle, viewShowsEvents, type FeedView } from "@/lib/feedView";
import { PinnedStoriesDeck } from "@/components/feed/PinnedStoriesDeck";
import { usePinnedStories } from "@/hooks/usePinnedStories";
import { showEventsInFeed, whatsOnSets, londonToday, londonTime, individualEvents } from "@/lib/whatsOn";
import { useWhatsOnEvents, useEventsFeed, usePublicEventThemes, eventsFeedKey } from "@/hooks/useFeedEvents";
import { readerEventSets, readerEventRun, type ReaderEventSet } from "@/lib/eventThemes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { canManageFeed } from "@/lib/feedAccess.functions";
const FilterModal = React.lazy(() => import("@/components/FilterModal").then(m => ({ default: m.FilterModal })));
import { DonationButton } from "@/components/DonationButton";
const DonationModal = React.lazy(() => import("@/components/DonationModal").then(m => ({ default: m.DonationModal })));
import { Hash, MapPin, RefreshCw } from "lucide-react";
import { FeedHamburgerMenu } from "@/components/feed/FeedHamburgerMenu";
import { SubscribeMenu } from "@/components/feed/SubscribeMenu";
import { PlayModeMenu } from "@/components/feed/PlayModeMenu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { createHeadlineStopTracker, type HeadlineStopTracker } from "@/lib/headlineStopTracker";

import { useVisitorTracking } from "@/hooks/useVisitorTracking";
import { useStoryImpressionTracking } from "@/hooks/useStoryImpressionTracking";
import { TopicFeedSEO } from "@/components/seo/TopicFeedSEO";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useStoryNotifications } from "@/hooks/useStoryNotifications";
import { CookieConsent } from "@/components/CookieConsent";
const NotificationPreferencesModal = React.lazy(() => import("@/components/NotificationPreferencesModal").then(m => ({ default: m.NotificationPreferencesModal })));
const CommunityPulseSlides = React.lazy(() => import("@/components/CommunityPulseSlides").then(m => ({ default: m.CommunityPulseSlides })));
import { useCommunityPulseKeywords } from "@/hooks/useCommunityPulseKeywords";
import { useStoryViewTracker } from "@/hooks/useStoryViewTracker";
import { Link } from "@/lib/router-compat";
import { useTopicFavicon } from "@/hooks/useTopicFavicon";
import { useAutomatedInsightCards, trackInsightCardDisplay } from "@/hooks/useAutomatedInsightCards";
import { useQuizCards } from "@/hooks/useQuizCards";
import { useTopicMetadata } from "@/hooks/useTopicMetadata";
const FeedOnboardingOrchestrator = React.lazy(() => import("@/components/onboarding/FeedOnboardingOrchestrator").then(m => ({ default: m.FeedOnboardingOrchestrator })));
const InlinePWACard = React.lazy(() => import("@/components/onboarding/InlinePWACard").then(m => ({ default: m.InlinePWACard })));
import { useParliamentaryInsightCards } from "@/hooks/useParliamentaryInsightCards";
import { useParliamentaryDigestCards } from "@/hooks/useParliamentaryDigestCards";
import { InlineEmailSignupCard } from "@/components/feed/InlineEmailSignupCard";
import { ShortCard } from "@/components/feed/ShortCard";
import { BlueskyCard } from "@/components/feed/BlueskyCard";
import { useFeedShorts } from "@/hooks/useFeedShorts";
import { useFeedLinks } from "@/hooks/useSocialLinks";
import { SocialLinkCard } from "@/components/feed/SocialLinkCard";
import { mixSocial } from "@/lib/socialLinks";
import { shortSlot } from "@/lib/feedCardPositions";

// Optimization #7: Lazy-load interstitial card components to reduce initial bundle
const SentimentCard = React.lazy(() => import("@/components/SentimentCard").then(m => ({ default: m.SentimentCard })));
const AutomatedInsightCard = React.lazy(() => import("@/components/AutomatedInsightCard").then(m => ({ default: m.AutomatedInsightCard })));
const QuizCard = React.lazy(() => import("@/components/quiz/QuizCard").then(m => ({ default: m.QuizCard })));
const ParliamentaryInsightCard = React.lazy(() => import("@/components/ParliamentaryInsightCard").then(m => ({ default: m.ParliamentaryInsightCard })));
const ParliamentaryDigestCard = React.lazy(() => import("@/components/ParliamentaryDigestCard").then(m => ({ default: m.ParliamentaryDigestCard })));
const FlashbackInsightsPanel = React.lazy(() => import("@/components/FlashbackInsightsPanel").then(m => ({ default: m.FlashbackInsightsPanel })));
import { useStoriesReactionsBatch } from "@/hooks/useStoriesReactionsBatch";
const MobileLoadErrorOverlay = React.lazy(() => import("@/components/MobileLoadErrorOverlay").then(m => ({ default: m.MobileLoadErrorOverlay })));
import { 
  FEED_CARD_POSITIONS, 
  shouldShowCard, 
  getCardIndex,
  isWhatsOnPosition,
  logCollisionReport 
} from "@/lib/feedCardPositions";
import { buildShareUrl } from "@/lib/urlUtils";
import { isInAppBrowser } from "@/lib/deviceUtils";
import { FEED_FILTERS_ENABLED, READER_ONBOARDING_EXTRAS } from "@/lib/featureFlags";
import { FEATURES } from "@/lib/featureFlags";
import { hideFeedSplash } from "@/components/feed/FeedSplash";

// Helper functions using centralized position system
const shouldShowSentiment = (idx: number) => shouldShowCard('sentiment', idx);
const getSentimentIndex = (idx: number) => getCardIndex('sentiment', idx);
const shouldShowAutomatedInsight = (idx: number) => shouldShowCard('automatedInsight', idx);
const getAutomatedInsightIndex = (idx: number) => getCardIndex('automatedInsight', idx);
const shouldShowQuiz = (idx: number) => shouldShowCard('quiz', idx);
const getQuizIndex = (idx: number) => getCardIndex('quiz', idx);
const shouldShowParliamentary = (idx: number) => shouldShowCard('parliamentary', idx);
const shouldShowParliamentaryDigest = (idx: number) => shouldShowCard('parliamentaryDigest', idx);
const shouldShowFlashback = (idx: number) => shouldShowCard('flashback', idx);
const shouldShowCommunityPulseCard = (idx: number) => shouldShowCard('communityPulse', idx);
const getCommunityPulseIndex = (idx: number) => getCardIndex('communityPulse', idx);
const shouldShowEmailBriefing = (idx: number) => shouldShowCard('emailBriefing', idx);

// Log position map on mount (development only)
if (import.meta.env.DEV) {
  logCollisionReport(50);
}

// Keeps a lazily loaded pop-up mounted once it has opened, so its closing animation still plays.
function useOnceTrue(v: boolean) { const r = useRef(false); if (v) r.current = true; return r.current; }

const TopicFeed = ({ privatePreview = false }: { privatePreview?: boolean } = {}) => {
  const { slug } = useParams<{ slug: string }>();
  // First screen fetched with the page (route loader), so card 1 needs no extra calls.
  const firstScreen = (useMatch({ from: '/feed/$slug/', shouldThrow: false })?.loaderData as { firstScreen?: FeedFirstScreen | null } | undefined)?.firstScreen ?? null;
  const { user } = useAuth();
  const { toast } = useToast();
  const observerRef = useRef<IntersectionObserver | null>(null);
  // Optimization #2: Shared IntersectionObserver for story view tracking
  const sharedStoryObserverRef = useRef<IntersectionObserver | null>(null);
  const storyObserverMapRef = useRef<Map<Element, string>>(new Map());
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const [showDonationModal, setShowDonationModal] = useState(false);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const notificationMounted = useOnceTrue(showNotificationModal);
  const donationMounted = useOnceTrue(showDonationModal);
  const [storiesWithSwipes, setStoriesWithSwipes] = useState<Set<string>>(new Set());
  const [hasCheckedNotificationStatus, setHasCheckedNotificationStatus] = useState(false);
  const [shouldShowNotificationPrompt, setShouldShowNotificationPrompt] = useState(false);
  const [scrollPastStoriesWithSwipes, setScrollPastStoriesWithSwipes] = useState(false);
  // showCollectionsHint removed - collections now in hamburger menu
  const [storiesScrolledPast, setStoriesScrolledPast] = useState(0);
  const [showPlayModePulse, setShowPlayModePulse] = useState(false);
  const [hasScrolled, setHasScrolled] = useState(false);
  const [topicLikedCount, setTopicLikedCount] = useState<number>(0);
  
  // Track story views for PWA prompt trigger
  const { incrementStoriesViewed } = useStoryViewTracker(slug || '');

  // Connection warmup for in-app browsers (Gmail, etc.)
  // Primes the Supabase connection to reduce cold-start latency
  useEffect(() => {
    if (isInAppBrowser()) {
      if (import.meta.env.DEV) console.log('🔌 Warming up Supabase connection for in-app browser...');
      const warmupConnection = async () => {
        try {
          await supabase.from('topics').select('id').limit(1);
          if (import.meta.env.DEV) console.log('✅ Connection warmup complete');
        } catch {
          if (import.meta.env.DEV) console.log('⚠️ Connection warmup failed (non-critical)');
        }
      };
      warmupConnection();
    }
  }, []);
  const {
    stories: filteredStories,
    content: filteredContent,
    topic,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    selectedKeywords,
    availableKeywords,
    isModalOpen,
    setIsModalOpen,
    toggleKeyword,
    clearAllFilters,
    removeKeyword,
    hasActiveFilters,
    isServerFiltering,
    selectedLandmarks,
    availableLandmarks,
    toggleLandmark,
    removeLandmark,
    selectedOrganizations,
    availableOrganizations,
    toggleOrganization,
    removeOrganization,
    selectedSources,
    availableSources,
    toggleSource,
    removeSource,
    isLive,
    hasNewStories,
    newStoryCount,
    refreshFromNewStories,
    ensureFilterStoryIndexLoaded,
    // Split loading states for instant header
    topicLoading,
    storiesLoading,
    isRefreshing,
    usingCachedContent,
    // Error handling for mobile
    loadError,
    retryCount,
    retryLoad,
    // Filter readiness state
    filterIndexLoading,
    filterOptionsReady,
    // Prefetch for "More like this"
    prefetchForFilter
  } = useHybridTopicFeedWithKeywords(slug || '', firstScreen, privatePreview);

  // Uploads have unique immutable URLs. Reuse them across visits for CDN/browser caching.
  const logoSrc = topic?.branding_config?.logo_url;

  // OPTIMIZED: Fetch all secondary metadata in parallel via cached React Query
  // Seed the loader's first screen into the query cache once, so settings and events don't wait for their own calls.
  const queryClient = useQueryClient();
  useState(() => {
    if (!firstScreen) return null;
    if (firstScreen.insight && !queryClient.getQueryData(['topic-insight-settings', firstScreen.topicId])) {
      queryClient.setQueryData(['topic-insight-settings', firstScreen.topicId], firstScreen.insight);
    }
    if (firstScreen.events && !queryClient.getQueryData(eventsFeedKey(firstScreen.topicId))) {
      queryClient.setQueryData(eventsFeedKey(firstScreen.topicId), { pages: [firstScreen.events], pageParams: [0] });
    }
    return null;
  });
  // Header-only figures wait until card 1 is up.
  const { data: topicMetadata } = useTopicMetadata(topic?.id, slug, filteredStories.length > 0 || !loading);
  const avgDailyStories = topicMetadata.avgDailyStories;
  const playModeEnabled = topicMetadata.playModeEnabled;
  const siftEnabled = topicMetadata.siftEnabled;
  const latestDaily = topicMetadata.latestDailyRoundup;
  const latestWeekly = topicMetadata.latestWeeklyRoundup;
  const quizCardsEnabled = topicMetadata.quizCardsEnabled;

  // OPTIMIZED: Batch fetch reaction counts for all visible stories in single RPC call
  const visibleStoryIds = useMemo(() => {
    return filteredContent
      .filter(item => item.type === 'story')
      .map(item => item.id)
      .filter(Boolean);
  }, [filteredContent]);
  
  const { countsMap: reactionCountsMap, updateCounts: updateReactionCounts } = useStoriesReactionsBatch(
    visibleStoryIds,
    topic?.id || ''
  );

  useEffect(() => {
    if (isModalOpen) {
      ensureFilterStoryIndexLoaded();
    }
  }, [isModalOpen, ensureFilterStoryIndexLoaded]);
  const filterMounted = useOnceTrue(isModalOpen);

  // Extract matching keywords/landmarks/organizations from a story
  const computeStoryFilterMatches = useCallback(
    (story: any) => {
      if (!topic) return [];

      const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const combinedText = `${story?.title ?? ''} ${(story?.slides ?? []).map((s: any) => s?.content ?? '').join(' ')}`.toLowerCase();

      const candidates = [
        { type: 'landmark' as const, items: topic.landmarks || [] },
        { type: 'organization' as const, items: topic.organizations || [] },
        { type: 'keyword' as const, items: topic.keywords || [] },
      ];

      const matches: { type: 'landmark' | 'organization' | 'keyword'; value: string }[] = [];

      // Pass 1: word-boundary matches (best quality) - collect up to 2
      for (const group of candidates) {
        for (const raw of group.items) {
          const value = String(raw || '').trim();
          if (value.length <= 2) continue;
          if (value.toLowerCase() === topic.name?.toLowerCase()) continue;

          const escaped = escapeRegExp(value.toLowerCase());
          const wordBoundaryRegex = new RegExp(`\\b${escaped}\\b`, 'i');
          if (wordBoundaryRegex.test(combinedText)) {
            matches.push({ type: group.type, value });
            if (matches.length >= 2) break;
          }
        }
        if (matches.length >= 2) break;
      }

      // Pass 2: looser substring match if we need more matches
      if (matches.length < 2) {
        for (const group of candidates) {
          for (const raw of group.items) {
            const value = String(raw || '').trim();
            if (value.length <= 2) continue;
            if (value.toLowerCase() === topic.name?.toLowerCase()) continue;
            if (matches.some(m => m.value.toLowerCase() === value.toLowerCase())) continue;

            if (combinedText.includes(value.toLowerCase())) {
              matches.push({ type: group.type, value });
              if (matches.length >= 2) break;
            }
          }
          if (matches.length >= 2) break;
        }
      }

      return matches;
    },
    [topic]
  );

  // Prefetch filter results when "More like this" button appears
  const handlePrefetchFilter = useCallback(
    (story: any) => {
      const matches = computeStoryFilterMatches(story);
      if (matches.length === 0) return;

      // Compute the combined keywords that will be passed to the server
      const combinedKeywords = matches.map(m => m.value);
      prefetchForFilter(combinedKeywords, []);
    },
    [computeStoryFilterMatches, prefetchForFilter]
  );

  const handleMoreLikeThis = useCallback(
    (story: any) => {
      if (!topic) return;

      const matches = computeStoryFilterMatches(story);

      if (matches.length === 0) {
        setIsModalOpen(true);
        toast({
          title: 'No match found',
          description: 'Open filters to pick a keyword, landmark, or organization.',
        });
        return;
      }

      clearAllFilters();

      // Apply all matches (OR logic - each toggle adds to the filter)
      for (const match of matches) {
        if (match.type === 'landmark') toggleLandmark(match.value);
        else if (match.type === 'organization') toggleOrganization(match.value);
        else toggleKeyword(match.value);
      }

      // Scroll to top of feed so user sees filtered results
      window.scrollTo({ top: 0, behavior: 'smooth' });

      const filterDescription = matches.map(m => m.value).join(' or ');
      toast({
        title: 'Filtering',
        description: filterDescription,
      });
    },
    [topic, computeStoryFilterMatches, clearAllFilters, toggleLandmark, toggleOrganization, toggleKeyword, toast]
  );

  // Debug helper for resetting collections hint removed - collections now in hamburger menu

  // Track visitor for analytics
  const visitorId = useVisitorTracking(privatePreview ? undefined : topic?.id);
  
  // Track story impressions when stories are viewed
  const { trackImpression } = useStoryImpressionTracking(topic?.id);
  const stopTrackerRef = useRef<HeadlineStopTracker | null>(null);
  const stopNodesRef = useRef<Map<Element, { id: string; pos: number }>>(new Map());
  const isOwnFeed = !!user && !!topic && (topic as any).created_by === user.id;
  const topicId = topic?.id;
  const { data: canManage = false } = useQuery({
    queryKey: ["can-manage-feed", topicId, user?.id],
    queryFn: () => topicId ? canManageFeed({ data: { topicId } }) : false,
    enabled: !!user && !!topicId,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  // "What's on": one fetch; the same card set (up to 8 events) at each What's on position
  const eventsInFeed = showEventsInFeed(topic?.events_enabled, topicMetadata?.eventsCardsEnabled);
  // Events-led feeds and individual event cards (feed settings; news-led + grouped is the default)
  const eventsLed = topic?.feed_lead === 'events' && eventsInFeed;
  const individualCards = eventsInFeed && eventCardMode(topic?.feed_lead, topic?.event_cards) === 'individual';
  const { data: publicThemes } = usePublicEventThemes(topic?.id, eventsInFeed);
  const { data: whatsOnEvents } = useWhatsOnEvents(topic?.id, eventsInFeed && (!individualCards || (publicThemes?.length ?? 0) > 0));
  // Reader switch (Events | All | News): only when the feed has both to show
  const [chosenView, setChosenView] = useState<FeedView>('all');
  const { events: feedEventsRaw, isLoading: eventsLoading, hasMore: eventsHasMore, loadingMore: eventsLoadingMore, loadMore: loadMoreEvents } = useEventsFeed(topic?.id, individualCards || (eventsInFeed && chosenView === 'events'));
  const eventCurrency = (topic as any)?.event_currency ?? null;
  const { data: feedShorts } = useFeedShorts(topic?.id, FEATURES.socialSources && topic?.social_sources_enabled === true);
  const { data: feedLinks } = useFeedLinks(topic?.id, FEATURES.socialSources && topic?.social_sources_enabled === true);
  // One list for the social slots: picked links, Shorts and Bluesky posts, newest first, a picked video shown once
  const feedSocial = useMemo(() => mixSocial(feedShorts ?? [], feedLinks ?? []), [feedShorts, feedLinks]);
  const whatsOnToday = londonToday();
  const whatsOnClock = londonTime().slice(0, 4); // re-group every 10 minutes
  const whatsOn = useMemo(() => readerEventSets(whatsOnSets(whatsOnEvents ?? [], whatsOnToday, londonTime()), publicThemes ?? []), [whatsOnEvents, publicThemes, whatsOnToday, whatsOnClock]);
  const feedEvents = useMemo(() => individualEvents(feedEventsRaw ?? [], whatsOnToday, londonTime()), [feedEventsRaw, whatsOnToday, whatsOnClock]);
  const eventRun = useMemo(() => readerEventRun(feedEvents, whatsOn, !eventsHasMore), [feedEvents, whatsOn, eventsHasMore]);
  const feedBrand = topic?.branding_config?.primary_color || (topic as any)?.illustration_primary_color;
  // Owner-chosen top bar and background; everything on them is contrast-picked (null = default look)
  const topBarChoice = topic?.branding_config?.top_bar_color;
  const backgroundChoice = topic?.branding_config?.feed_background_color;
  const surfaces = useMemo(
    () => feedSurfaceStyles({ topBar: topBarChoice, background: backgroundChoice, brand: feedBrand }),
    [topBarChoice, backgroundChoice, feedBrand],
  );
  // Quiet loading screen (sent with the page): fade out once card 1 is up, or loading has ended either way.
  const splashDone = filteredContent.length > 0 || feedEvents.length > 0 || (!loading && !eventsLoading);
  useEffect(() => { if (splashDone) requestAnimationFrame(() => hideFeedSplash()); }, [splashDone]);
  useEffect(() => { const t = setTimeout(hideFeedSplash, 10000); return () => clearTimeout(t); }, []);
  const viewToggleShown = showFeedViewToggle(
    eventsInFeed,
    individualCards ? feedEvents.length : whatsOn.length,
    filteredContent.filter((item) => item.type === 'story').length,
  );
  const feedView = effectiveFeedView(chosenView, viewToggleShown);
  const eventsInView = viewShowsEvents(feedView);
  const renderEventCard = (e: (typeof feedEvents)[number]) => (
    <div key={`event-${e.id}`} id={`event-card-${e.id}`} className="w-full max-w-2xl scroll-mt-24">
      <EventCard event={e} brandColor={feedBrand} isOwner={isOwnFeed} currency={eventCurrency} />
    </div>
  );
  const renderGroupedEvents = (set: ReaderEventSet, key: string) => (
    <div key={key} className="w-full max-w-2xl">
      <WhatsOnCard events={set.events} label={set.themeId ? "" : set.label}
        {...(set.themeId ? { title: set.label, art: set.theme ? groupArt(set.theme) : null } : {})}
        today={whatsOnToday} brandColor={set.theme?.accent_color || feedBrand} isOwner={isOwnFeed}
        suggestTopicId={topicMetadata?.readerEventSubmissions ? topic?.id : null} />
    </div>
  );
  const renderEventUnit = (unit: (typeof eventRun)[number]) => unit.kind === "set"
    ? renderGroupedEvents(unit.set, `event-set-${unit.set.themeId ?? unit.set.kind}`)
    : renderEventCard(unit.event);
  useEffect(() => {
    if (!topic?.id) return;
    const t = createHeadlineStopTracker(topic.id, { skip: isOwnFeed });
    stopTrackerRef.current = t;
    stopNodesRef.current.forEach(({ id, pos }, el) => { if (el.isConnected) t.observe(el, id, pos); });
    return () => { t.destroy(); stopTrackerRef.current = null; };
  }, [topic?.id, isOwnFeed]);

  // Detect first scroll and show pulse animation on play mode icon
  useEffect(() => {
    if (!READER_ONBOARDING_EXTRAS) return;
    if (!playModeEnabled || !slug) return;

    // Check if user has already seen the pulse
    const pulseKey = `play_mode_pulse_shown_${slug}`;
    const hasSeenPulse = localStorage.getItem(pulseKey);

    if (hasSeenPulse) return;

    const handleScroll = () => {
      if (!hasScrolled) {
        setHasScrolled(true);
        setShowPlayModePulse(true);
        localStorage.setItem(pulseKey, 'true');
        
        // Stop pulsing after 3 seconds
        setTimeout(() => {
          setShowPlayModePulse(false);
        }, 3000);
      }
    };

    window.addEventListener('scroll', handleScroll, { once: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [playModeEnabled, slug, hasScrolled]);

  // Check if user already has notifications enabled for this topic
  useEffect(() => {
    if (!READER_ONBOARDING_EXTRAS) return;
    if (!topic?.id || hasCheckedNotificationStatus) return;
    
    const checkNotificationStatus = async () => {
      // Check localStorage first to see if they've been prompted this session
      const promptKey = `notification_prompt_shown_${topic.id}`;
      const hasBeenPrompted = localStorage.getItem(promptKey);
      
      if (hasBeenPrompted) {
        setHasCheckedNotificationStatus(true);
        return;
      }

      // Check if this feed has any active subscriptions (privacy-safe existence check)
      const { data: hasSubscriptions } = await (supabase as any)
        .rpc('topic_has_active_signups', { p_topic_id: topic.id });

      // If no subscriptions, mark them as eligible for prompt
      if (!hasSubscriptions) {
        setShouldShowNotificationPrompt(true);
      }
      
      setHasCheckedNotificationStatus(true);
    };

    checkNotificationStatus();
  }, [topic?.id, hasCheckedNotificationStatus]);

  // Track story swipes - only count stories where user has swiped at least once
  const handleStorySwipe = useCallback((storyId: string) => {
    // Track story impression when user swipes through slides
    trackImpression(storyId);
    
    if (!shouldShowNotificationPrompt || !topic?.id) return;

    setStoriesWithSwipes(prev => {
      const newSet = new Set(prev);
      newSet.add(storyId);
      return newSet;
    });
  }, [shouldShowNotificationPrompt, topic?.id, trackImpression]);

  // Collections hint removed - collections now in hamburger menu

  // Track when user scrolls past stories they've engaged with.
  // Kept stable (latest values via a ref) so scrolling past a story never re-renders every card.
  const scrolledPastCountRef = useRef(0);
  const scrolledPastImplRef = useRef<() => void>(() => {});
  scrolledPastImplRef.current = () => {
    scrolledPastCountRef.current += 1;
    // Only the in-feed install card shows this count, so only update state when it can appear.
    if (READER_ONBOARDING_EXTRAS) setStoriesScrolledPast(scrolledPastCountRef.current);

    if (!shouldShowNotificationPrompt || !topic?.id) return;
    if (storiesWithSwipes.size < 2) return;

    // User has swiped on 2+ stories and is now scrolling past them
    if (!scrollPastStoriesWithSwipes) {
      setScrollPastStoriesWithSwipes(true);
      setShowNotificationModal(true);
      // Mark as prompted so we don't show again this session
      localStorage.setItem(`notification_prompt_shown_${topic.id}`, 'true');
      setShouldShowNotificationPrompt(false);
    }
  };
  const handleStoryScrolledPast = useCallback(() => scrolledPastImplRef.current(), []);

  // Update favicon based on topic branding (pass full branding config for optimized variants)
  const branding = topic?.branding_config as any;
  useTopicFavicon(branding);

  // Optimization #5: Defer secondary hooks until main feed has rendered
  // Parked features (docs/parked-features.md) never load or show while switched off.
  const { sentimentCards } = useSentimentCards(storiesLoading || !FEATURES.sentiment ? undefined : topic?.id);
  const { data: pulseData } = useCommunityPulseKeywords(storiesLoading || !FEATURES.communityDiscussion ? '' : (topic?.id || ''));
  const { data: insightCardsData } = useAutomatedInsightCards(
    storiesLoading ? undefined : topic?.id, 
    !storiesLoading && (topic?.automated_insights_enabled ?? true)
  );
  const insightCards = insightCardsData ?? NO_INSIGHT_CARDS;
  
  // Optimization #5: Defer secondary hooks until main feed has rendered
  const { unansweredQuestions: quizQuestions, visitorId: quizVisitorId, markAsAnswered } = useQuizCards(
    storiesLoading ? undefined : topic?.id, 
    !storiesLoading && quizCardsEnabled, 
    user?.id
  );
  
  const { votes: parliamentaryVotes, hasData: hasParliamentaryData } = useParliamentaryInsightCards(
    storiesLoading ? undefined : topic?.id,
    topic?.topic_type,
    FEATURES.parliament && !storiesLoading && (topic as any)?.parliamentary_tracking_enabled && topicMetadata.parliamentaryCardsEnabled
  );
  
  const { votes: parliamentaryDigestVotes, hasData: hasParliamentaryDigest } = useParliamentaryDigestCards(
    storiesLoading ? undefined : topic?.id,
    topic?.topic_type,
    FEATURES.parliament && !storiesLoading && (topic as any)?.parliamentary_tracking_enabled && topicMetadata.parliamentaryCardsEnabled
  );
  

  // Show community pulse slides only if topic has community intelligence enabled and has keywords
  const shouldShowCommunityPulse = FEATURES.communityDiscussion && topic?.community_intelligence_enabled && pulseData && pulseData.keywords.length > 0;


  // With pinned stories on show, What's on leads the feed so the deck isn't followed by a repeat.
  const { data: deckStories } = usePinnedStories(topic?.id);
  const pinsFirst = feedView !== 'events' && (deckStories?.length ?? 0) > 0;

  const lastStoryContentIndex = useMemo(() => {
    let lastIndex = -1;
    filteredContent.forEach((item, index) => {
      if (item.type === 'story') {
        lastIndex = index;
      }
    });
    return lastIndex;
  }, [filteredContent]);

  // Note: Visitor tracking already called at line 155

  // Enable browser notifications for new stories
  const feedState = topic as unknown as { is_public?: boolean; is_archived?: boolean } | null | undefined;
  useStoryNotifications(topic?.id, topic?.name || '', slug, feedState?.is_public !== false && feedState?.is_archived !== true);

  // Scroll detection for sticky header
  useEffect(() => {
    const handleScroll = () => {
      const scrollPosition = window.scrollY;
      setIsScrolled(scrollPosition > 200);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Intersection Observer for infinite scroll with mobile-specific optimization
  const isAndroid = /Android/.test(navigator.userAgent);
  const isMobile = isIOS || isAndroid;
  
  const lastStoryElementRef = useCallback((node: HTMLDivElement | null) => {
    if (loading || loadingMore) return;
    if (observerRef.current) observerRef.current.disconnect();
    
    // Mobile-specific: More aggressive rootMargin for better perceived performance
    const rootMargin = isMobile ? '400px' : '100px';
    
    observerRef.current = new IntersectionObserver(entries => {
      if (entries[0]!.isIntersecting && hasMore) {
        loadMore();
      }
    }, {
      threshold: 0.1,
      rootMargin
    });
    
    if (node) observerRef.current.observe(node);
  }, [loading, loadingMore, hasMore, loadMore, isMobile]);

  // Events-led feeds: one bottom sentinel loads whatever the run needs next —
  // news if the loaded events have room for more stories, else the next 20 events,
  // else (all events in) the rest of the news.
  const eventsObserverRef = useRef<IntersectionObserver | null>(null);
  const eventsSentinelRef = useCallback((node: HTMLDivElement | null) => {
    eventsObserverRef.current?.disconnect();
    if (!node) return;
    const storiesLoaded = filteredContent.filter((item) => item.type === 'story').length;
    const needNews = hasMore && storiesLoaded < newsSlotsWithin(feedEvents.length);
    eventsObserverRef.current = new IntersectionObserver((entries) => {
      if (!entries[0]!.isIntersecting || loading || loadingMore || eventsLoadingMore) return;
      if (needNews) loadMore();
      else if (eventsHasMore) void loadMoreEvents();
      else if (hasMore) loadMore();
    }, { rootMargin: isMobile ? '1200px' : '800px' });
    eventsObserverRef.current.observe(node);
  }, [filteredContent, feedEvents.length, hasMore, loading, loadingMore, eventsLoadingMore, eventsHasMore, loadMore, loadMoreEvents, isMobile]);

  // Events view: the next 20 events as the reader nears the end
  const eventsOnlyObserverRef = useRef<IntersectionObserver | null>(null);
  const eventsOnlySentinelRef = useCallback((node: HTMLDivElement | null) => {
    eventsOnlyObserverRef.current?.disconnect();
    if (!node) return;
    eventsOnlyObserverRef.current = new IntersectionObserver((entries) => {
      if (entries[0]!.isIntersecting && eventsHasMore && !eventsLoadingMore) void loadMoreEvents();
    }, { rootMargin: isMobile ? '1200px' : '800px' });
    eventsOnlyObserverRef.current.observe(node);
  }, [eventsHasMore, eventsLoadingMore, loadMoreEvents, isMobile]);
  

  useEffect(() => {
    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, []);

  // Optimization #2: Shared IntersectionObserver for story view tracking
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    
    sharedStoryObserverRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            incrementStoriesViewed();
            sharedStoryObserverRef.current?.unobserve(entry.target);
            storyObserverMapRef.current.delete(entry.target);
          }
        });
      },
      { threshold: 0.5 }
    );

    return () => {
      sharedStoryObserverRef.current?.disconnect();
      storyObserverMapRef.current.clear();
    };
  }, [incrementStoriesViewed]);

  // Optimization #6: Pre-compute filter matches into a Map
  const filterMatchesMap = useMemo(() => {
    const map = new Map<string, { type: 'landmark' | 'organization' | 'keyword'; value: string }[]>();
    if (!topic) return map;
    filteredContent.forEach(item => {
      if (item.type === 'story') {
        map.set(item.id, computeStoryFilterMatches(item.data));
      }
    });
    return map;
  }, [filteredContent, topic, computeStoryFilterMatches]);

  // Optimization #1: Memoize the entire feed render loop
  const feedItems = useMemo(() => {
    // Defensive duplicate detection
    const seenIds = new Set<string>();
    const duplicates: string[] = [];
    
    filteredContent.forEach(item => {
      if (item?.id) {
        if (seenIds.has(item.id)) {
          duplicates.push(item.id.substring(0, 8));
        } else {
          seenIds.add(item.id);
        }
      }
    });
    
    if (duplicates.length > 0) {
      console.warn(`⚠️ DUPLICATE CONTENT IDs IN FEED: ${duplicates.join(', ')}...`);
    }
    
    // Apply ghost filter FIRST to create displayable content array
    const displayableContent = filteredContent.filter(contentItem => {
      if (contentItem.type !== 'story') return true;
      const story = contentItem.data as any;
      const hasRealSlides = story.slides?.length > 0 && 
        !story.slides[0]?.id?.startsWith('placeholder-') &&
        story.slides[0]?.content !== 'Loading...';
      return hasRealSlides;
    });
    
    const lastDisplayableStoryIndex = displayableContent.length > 0 
      ? displayableContent.map(item => item.type).lastIndexOf('story')
      : -1;
    
    // One story card (and the in-feed install card after the fifth item)
    const renderStory = (story: any, storyIndex: number, index: number, watchForMore: boolean): React.ReactNode[] => {
      const items: React.ReactNode[] = [];
      const storyShareUrl = buildShareUrl(`/@${slug}/story/${story.id}`);
        
        items.push(
          <div
            key={`story-${story.id}`}
            className="w-full max-w-2xl"
            ref={(node) => {
              if (watchForMore) lastStoryElementRef(node);
              if (node) { stopNodesRef.current.set(node, { id: story.id, pos: storyIndex - 1 }); stopTrackerRef.current?.observe(node, story.id, storyIndex - 1); }
              if (node && sharedStoryObserverRef.current) {
                storyObserverMapRef.current.set(node, story.id);
                sharedStoryObserverRef.current.observe(node);
              }
            }}
          >
            <StoryCarousel 
              story={story} 
              storyUrl={storyShareUrl}
              {...opt("topicId", topic?.id)}
              storyIndex={index}
              {...opt("topicName", topic?.name)}
              topicSlug={slug}
              brandColor={topic?.branding_config?.primary_color || (topic as any)?.illustration_primary_color}
              coverStyle={resolveStoryCoverStyle(topic?.story_cover_style)}
              aiSummaryTag={topic?.ai_summary_tag === true}
              onStorySwipe={handleStorySwipe}
              onStoryScrolledPast={handleStoryScrolledPast}
              {...opt("onMoreLikeThis", FEED_FILTERS_ENABLED ? handleMoreLikeThis : undefined)}
              {...opt("onPrefetchFilter", FEED_FILTERS_ENABLED ? handlePrefetchFilter : undefined)}
              {...opt("prefetchedReactionCounts", reactionCountsMap.get(story.id))}
              onReactionCountsChange={updateReactionCounts}
            />
          </div>
        );

        if (shouldShowCard('pwaInstall', storyIndex)) {
          items.push(
            <div key="inline-pwa-card" className="w-full max-w-2xl">
              <Suspense fallback={null}><InlinePWACard
                topicName={topic?.name || ''}
                topicSlug={slug || ''}
                topicId={topic?.id}
                topicIcon={topic?.branding_config?.icon_url || topic?.branding_config?.logo_url}
              /></Suspense>
            </div>
          );
        }
      return items;
    };

    // What's on cards at a story position
    const renderEventsAt = (storyIndex: number, isStory: boolean): React.ReactNode[] => {
      const items: React.ReactNode[] = [];
      // What's on: after story 1, then at least 15 stories apart, never beside another extra card
      // News-led with individual cards: one event at each What's on position
      if (eventsInView && isStory && !eventsLed && individualCards && feedEvents.length > 0 && isWhatsOnPosition(storyIndex)) {
        const slot = whatsOnPositions(storyIndex).indexOf(storyIndex);
        const individualRun = eventRun.filter((u) => u.kind === "event");
        const hasThemes = whatsOn.some((s) => s.themeId);
        const unit = hasThemes ? (slot < eventRun.length ? eventRun[slot] : individualRun[(slot - eventRun.length) % individualRun.length]) : eventRun[slot % eventRun.length];
        if (unit) items.push(renderEventUnit(unit));
      }

      if (eventsInView && isStory && eventsInFeed && !individualCards && whatsOn.length > 0 && isWhatsOnPosition(storyIndex)) {
        const set = eventSetAtSlot(whatsOn, whatsOnPositions(storyIndex).indexOf(storyIndex));
        if (set) items.push(renderGroupedEvents(set, `events-${storyIndex}`));
      }

      return items;
    };

    // Extra cards (quiz, email sign-up …) at a position: stories in a news-led feed, events in an events-led one
    const renderExtras = (storyIndex: number, index: number, isStory: boolean): React.ReactNode[] => {
      const items: React.ReactNode[] = [];
      // Community pulse cards
      if (shouldShowCommunityPulseCard(storyIndex) && shouldShowCommunityPulse && topic && pulseData) {
        items.push(
          <div key={`community-pulse-${storyIndex}`} className="w-full max-w-2xl">
            <Suspense fallback={null}><CommunityPulseSlides
              keywords={pulseData.keywords}
              timeframe="48h"
              mostActiveThreadUrl={pulseData.mostActiveThread?.url}
              mostActiveThreadTitle={pulseData.mostActiveThread?.title}
            /></Suspense>
          </div>
        );
      }

      // Sentiment cards - wrapped in Suspense for lazy loading
      if (FEATURES.sentiment && shouldShowSentiment(storyIndex) && sentimentCards.length > 0) {
        const keywordCards = sentimentCards.filter(card => card.card_type !== 'comparison');
        const comparisonCards = sentimentCards.filter(card => card.card_type === 'comparison');
        const totalSentimentCardsShown = getSentimentIndex(storyIndex);
        const showComparison = (totalSentimentCardsShown + 1) % 4 === 0 && comparisonCards.length > 0;
        
        let sentimentCard;
        if (showComparison) {
          const comparisonIndex = Math.floor(totalSentimentCardsShown / 4) % comparisonCards.length;
          sentimentCard = comparisonCards[comparisonIndex];
        } else {
          const keywordSlotsUsed = totalSentimentCardsShown - Math.floor(totalSentimentCardsShown / 4);
          const keywordIndex = keywordSlotsUsed % keywordCards.length;
          sentimentCard = keywordCards[keywordIndex];
        }
        
        if (sentimentCard) {
          items.push(
            <div key={`sentiment-${sentimentCard.id}-${index}`} className="w-full max-w-2xl">
              <Suspense fallback={<Skeleton className="w-full h-48 rounded-lg" />}>
                <SentimentCard
                  id={sentimentCard.id}
                  keywordPhrase={sentimentCard.keyword_phrase}
                  content={sentimentCard.content}
                  sources={sentimentCard.sources}
                  sentimentScore={sentimentCard.sentiment_score}
                  confidenceScore={sentimentCard.confidence_score}
                  analysisDate={sentimentCard.analysis_date}
                  cardType={sentimentCard.card_type as 'quote' | 'trend' | 'comparison' | 'timeline'}
                  createdAt={sentimentCard.created_at}
                  updatedAt={sentimentCard.updated_at}
                />
              </Suspense>
            </div>
          );
        }
      }

      // Automated insight cards
      if (shouldShowAutomatedInsight(storyIndex) && insightCards.length > 0 && topic?.automated_insights_enabled) {
        const cardIndex = getAutomatedInsightIndex(storyIndex) % insightCards.length;
        const insightCard = insightCards[cardIndex];
        
        items.push(
          <div key={`insight-${insightCard!.id}-${index}`} className="w-full max-w-2xl">
            <Suspense fallback={<Skeleton className="w-full h-48 rounded-lg" />}>
              <AutomatedInsightCard 
                card={insightCard!} 
                topicSlug={slug}
              />
            </Suspense>
          </div>
        );
        trackInsightCardDisplay(insightCard!.id);
      }

      if (!(pinsFirst && isStory && storyIndex === 1)) items.push(...renderEventsAt(storyIndex, isStory));

      // Quiz cards
      if (shouldShowQuiz(storyIndex) && quizQuestions.length > 0 && quizCardsEnabled) {
        const quizIndex = getQuizIndex(storyIndex) % quizQuestions.length;
        const quizQuestion = quizQuestions[quizIndex];
        
        if (quizQuestion) {
          items.push(
            <div key={`quiz-${quizQuestion.id}-${storyIndex}`} className="w-full max-w-2xl">
              <Suspense fallback={<Skeleton className="w-full h-48 rounded-lg" />}>
                <QuizCard
                  question={quizQuestion}
                  visitorId={quizVisitorId}
                  userId={user?.id}
                  topicSlug={slug}
                  onAnswered={markAsAnswered}
                />
              </Suspense>
            </div>
          );
        }
      }

      // Parliamentary insight cards
      if (FEATURES.parliament && shouldShowParliamentary(storyIndex) && hasParliamentaryData && parliamentaryVotes.length > 0 && topicMetadata?.parliamentaryCardsEnabled) {
        items.push(
          <div key={`parliamentary-insight-${storyIndex}`} className="w-full max-w-2xl">
            <Suspense fallback={<Skeleton className="w-full h-48 rounded-lg" />}>
              <ParliamentaryInsightCard votes={parliamentaryVotes} topicSlug={slug} />
            </Suspense>
          </div>
        );
      }

      // Parliamentary weekly digest
      if (FEATURES.parliament && shouldShowParliamentaryDigest(storyIndex) && hasParliamentaryDigest && parliamentaryDigestVotes.length > 0 && topicMetadata?.parliamentaryCardsEnabled) {
        items.push(
          <div key={`parliamentary-digest-${storyIndex}`} className="w-full max-w-2xl">
            <Suspense fallback={<Skeleton className="w-full h-48 rounded-lg" />}>
              <ParliamentaryDigestCard votes={parliamentaryDigestVotes} topicSlug={slug} />
            </Suspense>
          </div>
        );
      }

      // Flashback card
      if (shouldShowFlashback(storyIndex) && topic?.id && topicMetadata?.this_time_last_month_enabled) {
        items.push(
          <div key="flashback-insight" className="w-full max-w-2xl">
            <Suspense fallback={<Skeleton className="w-full h-48 rounded-lg" />}>
              <FlashbackInsightsPanel topicId={topic.id} topicSlug={slug} />
            </Suspense>
          </div>
        );
      }

      // Email briefing sign-up card
      if (shouldShowEmailBriefing(storyIndex) && topic?.id && topicMetadata?.emailSubscriptionsEnabled) {
        items.push(
          <div key={`email-briefing-${storyIndex}`} className="w-full max-w-2xl">
            <InlineEmailSignupCard
              topicId={topic.id}
              topicName={topic.name}
              topicSlug={slug || ''}
              topicLogoUrl={topic.branding_config?.icon_url || topic.branding_config?.logo_url}
              brandColor={topic.branding_config?.primary_color || topic.illustration_primary_color}
              topBarColor={topBarChoice}
            />
          </div>
        );
      }

      // Posts the owner picked by link, and the Shorts and Bluesky posts they approved: one per position, newest first
      const social = feedSocial.length ? feedSocial[shortSlot(storyIndex)] : undefined;
      if (social?.type === "link") items.push(<div key={`link-${social.link.id}`} className="w-full max-w-2xl"><SocialLinkCard link={social.link} brandColor={feedBrand} /></div>);
      else if (social) items.push(<div key={`short-${social.item.id}`} className="w-full max-w-2xl">{social.item.platform === "bluesky" ? <BlueskyCard item={social.item} /> : <ShortCard item={social.item} />}</div>);

      return items;
    };

    // Events-led: events are the run of cards; news and extras slot in counted against events
    if (eventsLed && individualCards && feedView === 'all') {
      const stories = displayableContent.filter((item) => item.type === 'story');
      const run: React.ReactNode[] = [];
      eventsLedRun(eventRun.length, stories.length, !eventsHasMore).forEach((item, k) => {
        if (item.kind === 'event') {
          const unit = eventRun[item.index];
          if (unit) run.push(renderEventUnit(unit));
        } else {
          const story = stories[item.index];
          if (story) run.push(...renderStory(story.data, item.index + 1, k, false));
        }
        if (item.extrasAt !== null) run.push(...renderExtras(item.extrasAt, k, false));
      });
      return run;
    }

    return displayableContent.map((contentItem, index) => {
      const storyIndex = displayableContent.slice(0, index + 1).filter(item => item.type === 'story').length;
      const isStory = contentItem.type === 'story';
      const items: React.ReactNode[] = pinsFirst && isStory && storyIndex === 1 ? renderEventsAt(1, true) : [];
      if (isStory) items.push(...renderStory(contentItem.data, storyIndex, index, index === lastDisplayableStoryIndex));
      items.push(...renderExtras(storyIndex, index, isStory));
      return items;
    }).flat();
  }, [
    filteredContent, slug, topic, lastStoryElementRef, handleStorySwipe,
    handleStoryScrolledPast, handleMoreLikeThis, handlePrefetchFilter,
    reactionCountsMap, updateReactionCounts, storiesScrolledPast,
    shouldShowCommunityPulse, pulseData, sentimentCards, insightCards,
    quizQuestions, quizCardsEnabled, quizVisitorId, user?.id, markAsAnswered,
    parliamentaryVotes, hasParliamentaryData, parliamentaryDigestVotes,
    hasParliamentaryDigest, topicMetadata, filterMatchesMap, isOwnFeed,
    eventsInFeed, whatsOn, whatsOnToday, eventsLed, individualCards, feedEvents, eventRun, feedBrand, eventsHasMore, eventCurrency,
    feedView, eventsInView, pinsFirst, feedShorts
  ]);

  if (loading) {
    return (
      <div className="min-h-dvh feed-background">
        <div className="container mx-auto px-4 py-8">
          {/* Loading skeleton for header */}
          <div className="text-center mb-8">
            <div className="flex items-center justify-center gap-2 mb-4">
              <Skeleton className="w-6 h-6 rounded-full" />
              <Skeleton className="w-64 h-10" />
            </div>
          </div>
          
          {/* Loading skeleton for filters */}
          <div className="mb-8">
            <Skeleton className="w-full h-12" />
          </div>
          
          {/* Loading skeleton for stories */}
          <div className="space-y-8">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="w-full h-96 rounded-lg" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Show mobile-friendly error overlay when load fails
  if (loadError && !topic && !loading) {
    return (
      <div className="min-h-dvh feed-background">
        <Suspense fallback={null}><MobileLoadErrorOverlay 
          error={loadError}
          onRetry={retryLoad}
          retryCount={retryCount}
          isRetrying={loading}
        /></Suspense>
      </div>
    );
  }

  if (!topic) {
    return (
      <div className="min-h-dvh feed-background">
        <div className="container mx-auto px-4 py-8">
          <div className="text-center space-y-4">
            <h1 className="text-4xl font-bold">Topic not found — Curatr</h1>
            <p className="text-muted-foreground">
              The topic you're looking for doesn't exist, has been deactivated, or is not publicly available.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Live pill: the usual green/blue, or one contrast-picked colour on an owner-chosen top bar
  const liveTone = livePillTone(surfaces.customTopBar, isRefreshing);

  return (
    <div className="min-h-dvh feed-background" style={surfaces.root}>
      {/* SEO Meta Tags */}
      <TopicFeedSEO
        topicName={topic.name}
        topicDescription={topic.branding_config?.subheader || topic.description}
        topicSlug={slug || ''}
        topicType={topic.topic_type}
        region={topic.region}
        logoUrl={topic.branding_config?.logo_url}
        stories={filteredContent.slice(0, 20).map(item => ({ id: item.data.id, title: item.data.title, created_at: item.data.created_at }))}
      />

      {/* Onboarding Orchestrator */}
      {READER_ONBOARDING_EXTRAS && <Suspense fallback={null}><FeedOnboardingOrchestrator
        topicSlug={slug || ''}
        playModeEnabled={playModeEnabled}
        config={{
          welcomeCardEnabled: (topic.branding_config as any)?.welcome_card_enabled,
          welcomeCardHeadline: (topic.branding_config as any)?.welcome_card_headline,
          welcomeCardCtaText: (topic.branding_config as any)?.welcome_card_cta_text,
          welcomeCardAboutLink: (topic.branding_config as any)?.welcome_card_about_link,
          aboutPageEnabled: (topic.branding_config as any)?.about_page_enabled,
        }}
      /></Suspense>}

      {isScrolled && topic && (
        <div className="fixed top-0 left-0 right-0 z-50 feed-header text-foreground backdrop-blur-sm border-b border-border" style={surfaces.header}>
          <div className="container mx-auto px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {topic.branding_config?.logo_url ? (
                  <img
                    src={logoSrc}
                    alt={`${topic.name} logo`}
                    className="h-[34px] w-auto object-contain"
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    {topic.topic_type === 'regional' ? (
                      <MapPin className="w-4 h-4 text-primary" />
                    ) : (
                      <Hash className="w-4 h-4 text-primary" />
                    )}
                    <span className="font-semibold text-lg">{topic.name}</span>
                  </div>
                )}
              {/* Background refresh is invisible - no indicator shown */}
              </div>
              {/* Clear filters button in sticky header */}
              {FEED_FILTERS_ENABLED && hasActiveFilters && (
                <button
                  onClick={clearAllFilters}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                >
                  <X className="w-3 h-3" />
                  Clear filters
                </button>
              )}
              <div className="flex items-center gap-2">
                {/* Subscribe dropdown */}
                <SubscribeMenu
                  canManage={canManage}
                  topicName={topic.name}
                  topicId={topic.id}
                  showLabel={false}
                  showPulse={shouldShowNotificationPrompt}
                />

                {/* Play / Sift: shown only when switched on in Extras */}
                <PlayModeMenu 
                  slug={slug!} 
                  showPulse={showPlayModePulse}
                  showLabel={false}
                  siftEnabled={siftEnabled}
                  playEnabled={playModeEnabled === true}
                />

                {/* Hamburger menu with about, filter, daily/weekly, archive */}
                <FeedHamburgerMenu
                  slug={slug!}
                  aboutPageEnabled={(topic.branding_config as any)?.about_page_enabled}
                  latestDaily={latestDaily!}
                  latestWeekly={latestWeekly!}
                  showFilters={FEED_FILTERS_ENABLED}
                  hasActiveFilters={hasActiveFilters}
                  onOpenFilters={() => setIsModalOpen(true)}
                  onClearFilters={clearAllFilters}
                  filterOptionsReady={filterOptionsReady}
                  loading={loading}
                  contentLength={filteredContent.length}
                />

                {/* Donation Button - Icon Only */}
                {topic.donation_enabled && topic.donation_config?.tiers?.length! > 0 && (
                  <DonationButton
                    onClick={() => setShowDonationModal(true)}
                    buttonText={topic.donation_config!.button_text || "Support"}
                    topicId={topic.id}
                    visitorId={visitorId}
                    iconOnly
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Instagram-style "New Stories Available" button */}
      {hasNewStories && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-top duration-300">
          <Button
            onClick={refreshFromNewStories}
            className="bg-primary text-primary-foreground shadow-lg hover:shadow-xl transition-all flex items-center gap-2 px-4 py-2 rounded-full"
          >
            <RefreshCw className="h-4 w-4" />
            <span className="font-medium">
              {newStoryCount > 1 ? `${newStoryCount} new stories available` : 'New story available'}
            </span>
          </Button>
        </div>
      )}

      {/* White banner header */}
      <div className="bg-background text-foreground border-b border-border" style={surfaces.header}>
        <div className="container mx-auto px-1 md:px-4 py-16">
          {/* Top-left: Live badge */}
          <div className="absolute left-4 top-4 flex items-center gap-2">
            {isLive && avgDailyStories > 1 ? (
              <span 
                data-onboarding="live-badge"
                className={`flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded-full border transition-colors duration-300 ${liveTone.pill}`}
              >
                <span className="relative flex h-2 w-2">
                  <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${liveTone.ping}`}></span>
                  <span className={`relative inline-flex rounded-full h-2 w-2 ${liveTone.dot}`}></span>
                </span>
                {isRefreshing ? 'Updating...' : `Live • ${Math.round(avgDailyStories)}/day`}
              </span>
            ) : isLive ? (
              <span 
                data-onboarding="live-badge"
                className={`flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded-full border transition-colors duration-300 ${liveTone.pill}`}
              >
                <span className="relative flex h-2 w-2">
                  <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${liveTone.ping}`}></span>
                  <span className={`relative inline-flex rounded-full h-2 w-2 ${liveTone.dot}`}></span>
                </span>
                {isRefreshing ? 'Updating...' : 'Live'}
              </span>
            ) : null}
          </div>

          {/* About moved to hamburger menu - no top-right icon needed */}

          {/* Topic Header - Clean and minimal with branding support */}
          <div className="text-center space-y-4">
            <div className="relative flex items-center justify-center mb-3">
              {/* Centered logo or title */}
              {topic.branding_config?.logo_url ? (
                <div className="flex justify-center w-full animate-fade-in">
                  <div className="w-full max-w-md md:max-w-lg lg:max-w-xl xl:max-w-2xl flex items-center justify-center feed-masthead-slot">
                    <img
                      src={logoSrc}
                      fetchPriority="high"
                      alt={`${topic.name} logo`}
                      className="feed-masthead"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {topic.topic_type === 'regional' ? (
                    <MapPin className="w-6 h-6 text-primary" />
                  ) : (
                    <Hash className="w-6 h-6 text-primary" />
                  )}
                  <h1 className="text-2xl sm:text-4xl font-bold bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
                    {topic.name}
                  </h1>
                </div>
              )}
              
              {/* Refreshing state is now shown in the Live pill */}
              
            </div>

            {topic.branding_config?.subheader ? (
              <p className="text-muted-foreground max-w-2xl mx-auto text-center px-1 md:px-4 mb-6">
                {topic.branding_config.subheader}
              </p>
            ) : topic.description ? (
              <p className="text-muted-foreground max-w-2xl mx-auto text-center px-1 md:px-4 mb-6">
                {topic.description}
              </p>
            ) : null}

            {/* Action buttons - Play, Subscribe, and Hamburger menu */}
            <div className="flex items-center justify-center gap-2 pt-2">
              {/* Subscribe dropdown */}
              <div data-onboarding="notifications">
                <SubscribeMenu
                  canManage={canManage}
                  topicName={topic.name}
                  topicId={topic.id}
                  showPulse={shouldShowNotificationPrompt}
                />
              </div>

              {/* Play / Sift: shown only when switched on in Extras */}
              <div data-onboarding="play-mode">
                <PlayModeMenu 
                  slug={slug!} 
                  showPulse={showPlayModePulse}
                  siftEnabled={siftEnabled}
                  playEnabled={playModeEnabled === true}
                />
              </div>

              {/* Hamburger menu with about, filter, daily/weekly, archive */}
              <FeedHamburgerMenu
                slug={slug!}
                aboutPageEnabled={(topic.branding_config as any)?.about_page_enabled}
                latestDaily={latestDaily!}
                latestWeekly={latestWeekly!}
                showFilters={FEED_FILTERS_ENABLED}
                hasActiveFilters={hasActiveFilters}
                onOpenFilters={() => setIsModalOpen(true)}
                onClearFilters={clearAllFilters}
                filterOptionsReady={filterOptionsReady}
                loading={loading}
                contentLength={filteredContent.length}
              />
            </div>
          </div>
        </div>
      </div>

      <main className={`container mx-auto px-1 md:px-4 py-8 ${isScrolled ? 'pt-16' : ''}`}>

        {/* Active filters banner with clear button */}
        {FEED_FILTERS_ENABLED && hasActiveFilters && (
          <div className="mb-6">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {selectedKeywords.map((keyword) => (
                <Badge
                  key={`keyword-${keyword}`}
                  variant="secondary"
                  className="flex items-center gap-1 pr-1"
                >
                  <span className="capitalize">{keyword}</span>
                  <button
                    onClick={() => removeKeyword(keyword)}
                    aria-label={`Remove ${keyword} filter`}
                    className="ml-1 hover:bg-destructive/20 rounded-full p-0.5 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              ))}
              {selectedLandmarks.map((landmark) => (
                <Badge
                  key={`landmark-${landmark}`}
                  variant="secondary"
                  className="flex items-center gap-1 pr-1"
                >
                  <span className="capitalize">{landmark}</span>
                  <button
                    onClick={() => toggleLandmark(landmark)}
                    aria-label={`Remove ${landmark} filter`}
                    className="ml-1 hover:bg-destructive/20 rounded-full p-0.5 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              ))}
              {selectedOrganizations.map((org) => (
                <Badge
                  key={`org-${org}`}
                  variant="secondary"
                  className="flex items-center gap-1 pr-1"
                >
                  <span className="capitalize">{org}</span>
                  <button
                    onClick={() => toggleOrganization(org)}
                    aria-label={`Remove ${org} filter`}
                    className="ml-1 hover:bg-destructive/20 rounded-full p-0.5 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              ))}
              {selectedSources.map((source) => (
                <Badge
                  key={`source-${source}`}
                  variant="outline"
                  className="flex items-center gap-1 pr-1"
                >
                  <span className="capitalize">{source.split('.')[0]}</span>
                  <button
                    onClick={() => removeSource(source)}
                    aria-label={`Remove ${source.split('.')[0]} filter`}
                    className="ml-1 hover:bg-destructive/20 rounded-full p-0.5 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              ))}
              <button
                onClick={clearAllFilters}
                className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
              >
                <X className="w-3 h-3" />
                Clear all
              </button>
            </div>
          </div>
        )}

        {/* Filter Modal */}
        {FEED_FILTERS_ENABLED && filterMounted && <Suspense fallback={null}><FilterModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          availableKeywords={availableKeywords}
          selectedKeywords={selectedKeywords}
          onKeywordToggle={toggleKeyword}
          availableLandmarks={availableLandmarks}
          selectedLandmarks={selectedLandmarks}
          onLandmarkToggle={toggleLandmark}
          availableOrganizations={availableOrganizations}
          selectedOrganizations={selectedOrganizations}
          onOrganizationToggle={toggleOrganization}
          availableSources={availableSources}
          selectedSources={selectedSources}
          onSourceToggle={toggleSource}
          onClearAll={clearAllFilters}
        /></Suspense>}

        {/* Donation Modal */}
        {topic && topic.donation_enabled && donationMounted && (
          <Suspense fallback={null}><DonationModal
            isOpen={showDonationModal}
            onClose={() => setShowDonationModal(false)}
            topicName={topic.name}
            topicId={topic.id}
            buttonText={topic.donation_config?.button_text || "Support this feed"}
            tiers={topic.donation_config?.tiers || []}
            visitorId={`visitor_${Date.now()}`}
          /></Suspense>
        )}

        {viewToggleShown && (
          <FeedViewToggle value={chosenView} onChange={setChosenView} brandColor={feedBrand} />
        )}

        {topic?.id && feedView !== 'events' && (
          <PinnedStoriesDeck topicId={topic.id} topicSlug={topic.slug} brandColor={feedBrand} />
        )}

        {/* Content with infinite scroll - chronologically ordered stories and parliamentary mentions */}
        {!loading && feedView === 'events' ? (
          <div className="space-y-6 md:space-y-8 flex flex-col items-center">
            {eventRun.map(renderEventUnit)}
            {eventsHasMore && <div ref={eventsOnlySentinelRef} className="h-px w-full" aria-hidden="true" />}
            {(eventsLoading || eventsLoadingMore) && (
              <div className="w-full max-w-2xl space-y-8">
                {[...Array(2)].map((_, i) => <Skeleton key={i} className="w-full h-96 rounded-lg" />)}
              </div>
            )}
          </div>
        ) : !loading && feedView === 'all' && eventsLed && individualCards && (feedEvents.length > 0 || eventsLoading) ? (
          <div className="space-y-6 md:space-y-8 flex flex-col items-center">
            {feedItems}
            {(eventsHasMore || hasMore) && <div ref={eventsSentinelRef} className="h-px w-full" aria-hidden="true" />}
            {(eventsLoading || eventsLoadingMore || loadingMore) && (
              <div className="w-full max-w-2xl space-y-8">
                {[...Array(2)].map((_, i) => <Skeleton key={i} className="w-full h-96 rounded-lg" />)}
              </div>
            )}
            {!eventsLoading && !eventsHasMore && !hasMore && !eventsLoadingMore && !loadingMore && topic && (
              <div className="pt-8">
                <EndOfFeedCTA topicName={topic.name} topicId={topic.id} topicSlug={topic.slug!}
                  topicIcon={topic.branding_config?.icon_url || topic.branding_config?.logo_url} />
              </div>
            )}
          </div>
        ) : !loading && filteredContent.length === 0 ? (
          <div className="text-center py-12 space-y-4">
            {hasActiveFilters ? (
              <>
                <p className="text-lg text-feed-on-background-muted">No stories match your selected filters</p>
                <p className="text-sm text-feed-on-background-muted">Try adjusting your keyword or source selections</p>
              </>
            ) : topic?.feed_lead === 'events' ? (
              <p className="text-lg text-feed-on-background-muted">No events coming up</p>
            ) : (
              <>
                <p className="text-lg text-feed-on-background-muted">No stories available yet</p>
                <p className="text-sm text-feed-on-background-muted">Check back soon for new content</p>
              </>
            )}
          </div>
        ) : filteredContent.length > 0 ? (
          <div className="space-y-6 md:space-y-8 flex flex-col items-center">
            {/* Optimization #1: Memoized feed items rendered below */}
            {feedItems}
            {/* Universal bottom sentinel for infinite scroll */}
            {hasMore && (
              <div 
                ref={(el) => {
                  if (el && lastStoryElementRef) {
                    lastStoryElementRef(el);
                    if (import.meta.env.DEV) console.log('🔭 Bottom sentinel mounted, infinite scroll active');
                  }
                }}
                className="h-px w-full" 
                aria-hidden="true" 
              />
            )}
            
            {/* Loading more indicator */}
            {(loadingMore || isServerFiltering) && (
              <div className="space-y-8">
                {[...Array(2)].map((_, i) => (
                  <Skeleton key={i} className="w-full h-96 rounded-lg" />
                ))}
                {isServerFiltering && (
                  <div className="text-center text-sm text-feed-on-background-muted">
                    Filtering stories...
                  </div>
                )}
              </div>
            )}
            
            {/* End of feed CTA */}
            {!hasMore && !loadingMore && (
              <div className="pt-8">
                <EndOfFeedCTA 
                  topicName={topic.name} 
                  topicId={topic.id}
                  topicSlug={topic.slug!}
                  topicIcon={topic.branding_config?.icon_url || topic.branding_config?.logo_url}
                />
              </div>
            )}
          </div>
        ) : hasActiveFilters ? (
          <div className="text-center py-12 space-y-4">
            <Hash className="w-12 h-12 mx-auto text-feed-on-background-muted/50" />
            <div>
              <h3 className="text-lg font-semibold mb-2 text-feed-on-background">No stories match your filters</h3>
              <p className="text-feed-on-background-muted mb-4">
                Try removing some keywords or adjusting your filters
              </p>
              <button
                onClick={clearAllFilters}
                className="text-primary hover:underline"
              >
                Clear all filters
              </button>
            </div>
          </div>
        ) : !loading && !loadingMore ? (
          <div className="text-center py-12 space-y-4">
            <Hash className="w-12 h-12 mx-auto text-feed-on-background-muted/50" />
            <div>
              <h3 className="text-lg font-semibold mb-2 text-feed-on-background">No stories yet</h3>
              <p className="text-feed-on-background-muted mb-4">
                This feed doesn't have any published content yet. Check back soon for fresh stories!
              </p>
            </div>
          </div>
        ) : null}
      </main>
      <footer className="py-8 text-center">
        <Link to="/cookies#settings" className="text-sm text-feed-on-background-muted underline underline-offset-2 hover:text-feed-on-background">
          Cookie settings
        </Link>
      </footer>

      {/* Notification Preferences Modal */}
      {topic?.id && <Suspense fallback={null}><InlinePWACard followOnOnly
        topicId={topic.id} topicName={topic.name} topicSlug={slug || ''}
        topicIcon={topic.branding_config?.icon_url || topic.branding_config?.logo_url}
      /></Suspense>}
      {notificationMounted && <Suspense fallback={null}><NotificationPreferencesModal
        isOpen={showNotificationModal}
        onClose={() => setShowNotificationModal(false)}
        topicName={topic?.name || ''}
        topicId={topic?.id || ''}
        isFirstTimePrompt={shouldShowNotificationPrompt}
      /></Suspense>}
      <CookieConsent variant="feed" />
    </div>
  );
};

const NO_INSIGHT_CARDS: never[] = [];

export default TopicFeed;