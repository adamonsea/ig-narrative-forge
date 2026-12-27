import { ANIMATION_CREDIT_COSTS } from '@/lib/billing';
import { heldStoryTag } from "@/lib/holdReason";
import { opt } from "@/lib/optionalProps";
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Loader2, Clock, XCircle, AlertCircle, Eye, RotateCcw, Zap, Check, Columns2, Pin } from "lucide-react";
import { formatDistanceToNow, format, isFuture } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { optimizeImageUrl } from "@/lib/imageOptimization";
import { useToast } from "@/hooks/use-toast";
import { useCredits } from "@/hooks/useCredits";
import { useAuth } from "@/hooks/useAuth";
import { CreditService } from "@/lib/creditService";
import { illustrateOnPublish } from "@/lib/illustrateOnPublish";
import { edgeErrorMessage } from "@/lib/edgeError";
import { ImageModel } from "@/components/ImageModelSelector";
import { AnimationInstructionsModal } from "@/components/topic-pipeline/AnimationInstructionsModal";
import { ReelStudioModal } from "@/components/reels/ReelStudioModal";
import { MultiTenantQueueItem } from "@/hooks/useMultiTenantTopicPipeline";
import { publicationFromUrl, resolvePublicationName } from "@/lib/urlUtils";
import { DeskBadge, DeskCard, MetaLine, PinButton, PublishSplitButton, SendButton, SpikeButton } from "./DeskCard";
import { useStorySend } from "@/hooks/useStorySend";
import { sentFor, sentLine, waitingFor } from "@/lib/storySend";
import { publishNowUpdate } from "@/lib/publishStory";
import { pinTimeLeft } from "@/lib/storyPin";
import { StoryDrawer, type PublishedStory } from "./StoryDrawer";
import { DuplicateCompareDrawer } from "./DuplicateCompareDrawer";
import { StoryFilters, type StorySort, type StoryTypeFilter } from "./StoryFilters";
import { liveHeadline } from "@/lib/liveHeadline";
import { writingState } from "@/lib/writingProgress";

/** Best-effort source label for a story. */
const storySourceLabel = (s: { publication_name?: string | null | undefined; source_url?: string | null | undefined }): string =>
  resolvePublicationName(s.publication_name, s.source_url) || 'Unknown source';

interface PublishedStoriesListProps {
  stories: PublishedStory[];
  processingItems?: MultiTenantQueueItem[] | undefined;
  onArchive: (storyId: string, title: string) => void;
  onReturnToReview: (storyId: string) => void;
  onDelete: (storyId: string, title: string) => void;
  onViewStory: (story: PublishedStory) => void;
  onCancelProcessing?: (queueId: string) => void;
  onRefresh: () => void;
  loading?: boolean | undefined;
  topicSlug?: string | undefined;
  topicId?: string | undefined;
  totalPublishedCount?: number | null | undefined;
  hasMorePublished?: boolean | undefined;
  loadingMorePublished?: boolean | undefined;
  onLoadMorePublished?: () => void;
  storyReads?: Record<string, number> | undefined;
  risingStoryId?: string | null | undefined;
  readingNowIds?: string[] | undefined;
  /** Something readers see after the story at this feed position (1 = after the first live story). */
  renderAfterFeedPosition?: (position: number) => React.ReactNode;
  /** Stories arrive already in the public feed's order and are all in the feed (Live now). */
  feedOrder?: boolean | undefined;
  /** The order this list starts in. "queue" keeps the order the story pool gave it. */
  defaultSort?: StorySort | undefined;
  /** Drafts waiting for the owner's OK: Publish and Skip always showing, no filters or pages. */
  toCheck?: boolean | undefined;
  onSkip?: (story: PublishedStory) => void;
  /** Waiting stories that repeat one already live, mapped to that live story. */
  repeatOf?: Map<string, PublishedStory> | undefined;
  /** Waiting stories Autopilot held for age, mapped to when it held them. */
  heldAt?: Map<string, string> | undefined;
  /** Publishing handled by the Desk, so the story moves into Live now at once. */
  onPublishNow?: (storyId: string, title: string, opts?: { withPicture?: boolean }) => Promise<void>;
  /** Just-published stories still getting their picture: shown faded until it lands. */
  settlingIds?: Set<string> | undefined;
  /** Stories the owner just published or skipped: they play their leave motion before going. */
  leavingIds?: Map<string, 'publish' | 'skip'> | undefined;
  /** Pinned stories (Live now only): story id → pinned until. */
  pins?: Record<string, string> | undefined;
  /** Pin a live story for a number of hours, or unpin with (null, 0). */
  onPin?: (storyId: string | null, hours: number) => Promise<void>;
}

export const PublishedStoriesList: React.FC<PublishedStoriesListProps> = ({
  stories,
  processingItems = [],
  onArchive,
  onReturnToReview,
  onDelete,
  onViewStory,
  onCancelProcessing,
  onRefresh,
  loading = false,
  topicSlug,
  topicId,
  totalPublishedCount = null,
  hasMorePublished = false,
  loadingMorePublished = false,
  onLoadMorePublished,
  storyReads,
  risingStoryId = null,
  readingNowIds = [],
  renderAfterFeedPosition,
  feedOrder = false,
  defaultSort = 'newest',
  toCheck = false,
  onSkip,
  repeatOf,
  heldAt,
  onPublishNow,
  settlingIds,
  leavingIds,
  pins = {},
  onPin,
}) => {
  const { toast } = useToast();
  const { credits } = useCredits();
  const { isAdmin, isSuperAdmin, isProductOwner } = useAuth();
  const [generatingIllustrations, setGeneratingIllustrations] = useState<Set<string>>(new Set());
  const [animatingVideos, setAnimatingVideos] = useState<Set<string>>(new Set());
  const [publishingNow, setPublishingNow] = useState<Set<string>>(new Set());
  const [pinningIds, setPinningIds] = useState<Set<string>>(new Set());
  // Send is a Live now action: other lists never ask where stories have gone.
  const { board: sendBoard, send: sendStory } = useStorySend(feedOrder ? topicId : undefined);
  const [cancellingQueue, setCancellingQueue] = useState<Set<string>>(new Set());
  const [openStoryId, setOpenStoryId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [storyFilter, setStoryFilter] = useState<StoryTypeFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<StorySort>(defaultSort);
  const pageSize = 10;
  const [illustrationStyle, setIllustrationStyle] = useState<string>('editorial_illustrative');
  const [animationModalStory, setAnimationModalStory] = useState<PublishedStory | null>(null);
  const [reelStory, setReelStory] = useState<PublishedStory | null>(null);

  // A story that has just finished writing says so for a few seconds, once it has landed in this list.
  const [justWritten, setJustWritten] = useState<{ id: string; title: string }[]>([]);
  const seenWriting = useRef<MultiTenantQueueItem[]>([]);
  const cancelledIds = useRef(new Set<string>());
  const [retrying, setRetrying] = useState<Set<string>>(new Set());
  const writingKey = processingItems.map((i) => i.id).join(',');
  useEffect(() => {
    const still = new Set(processingItems.map((i) => i.id));
    const gone = seenWriting.current.filter((i) => !still.has(i.id) && !cancelledIds.current.has(i.id))
      .map((i) => ({ id: i.id, title: i.article_title || i.title || '' })).filter((i) => i.title);
    seenWriting.current = processingItems;
    if (gone.length === 0) return;
    setJustWritten((prev) => [...prev, ...gone]);
    window.setTimeout(() => setJustWritten((prev) => prev.filter((x) => !gone.some((g) => g.id === x.id))), 8000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writingKey]);
  const landed = justWritten.filter((w) => stories.some((s) => s.title === w.title));

  /** Puts a story that failed to write back at the front for the next writing pass. */
  const handleRetryWriting = async (queueId: string) => {
    setRetrying(prev => new Set(prev.add(queueId)));
    try {
      await supabase.from('content_generation_queue').update({ error_message: null, attempts: 0 }).eq('id', queueId).eq('status', 'pending');
      onRefresh();
    } finally {
      setRetrying(prev => { const next = new Set(prev); next.delete(queueId); return next; });
    }
  };

  const handleCancelQueueItem = async (queueId: string) => {
    if (!onCancelProcessing) return;
    cancelledIds.current.add(queueId);
    setCancellingQueue(prev => new Set(prev.add(queueId)));
    try {
      await onCancelProcessing(queueId);
    } finally {
      setCancellingQueue(prev => { const next = new Set(prev); next.delete(queueId); return next; });
    }
  };

  /** The card picker chooses a shared duration, or zero to unpin. */
  const handleQuickPin = async (storyId: string, hours: number) => {
    if (!onPin) return;
    setPinningIds(prev => new Set(prev.add(storyId)));
    try {
      await onPin(storyId, hours);
    } finally {
      setPinningIds(prev => { const n = new Set(prev); n.delete(storyId); return n; });
    }
  };

  const handlePublishNow = async (storyId: string, title: string, opts: { withPicture?: boolean } = {}) => {
    setPublishingNow(prev => new Set(prev.add(storyId)));
    if (onPublishNow) {
      try {
        await onPublishNow(storyId, title, opts);
      } finally {
        setPublishingNow(prev => { const n = new Set(prev); n.delete(storyId); return n; });
      }
      return;
    }
    try {
      const publishedAt = new Date().toISOString();
      const { data, error } = await supabase
        .from('stories')
        .update(publishNowUpdate(publishedAt, opts))
        .eq('id', storyId)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('No story was updated. Check topic ownership and access.');
      toast({ title: 'Published Immediately', description: `"${title}" is now live.` });
      onRefresh();
      // Live now, so draw its picture if it has none (and the owner wants one); refresh again when it lands.
      if (opts.withPicture !== false) void illustrateOnPublish(storyId).then(onRefresh);
    } catch (e: any) {
      console.error('Error publishing story:', e);
      const detail = e?.message || 'Could not publish story';
      toast({
        title: 'Publish failed',
        description: e?.code === '57014'
          ? 'The database timed out. The story may still have published — refresh to check.'
          : detail,
        variant: 'destructive',
      });
    } finally {

      setPublishingNow(prev => { const n = new Set(prev); n.delete(storyId); return n; });
    }
  };

  const filteredStories = useMemo(() => {
    let list = stories;
    if (storyFilter === 'parliamentary') list = list.filter(s => s.is_parliamentary);
    else if (storyFilter === 'regular') list = list.filter(s => !s.is_parliamentary);
    if (sourceFilter !== 'all') list = list.filter(s => storySourceLabel(s) === sourceFilter);

    const byNewest = (a: PublishedStory, b: PublishedStory) => b.created_at.localeCompare(a.created_at);
    const sorted = [...list];
    if (sortMode === 'oldest') sorted.sort((a, b) => -byNewest(a, b));
    else if (sortMode === 'source') {
      sorted.sort((a, b) =>
        storySourceLabel(a).localeCompare(storySourceLabel(b)) || byNewest(a, b)
      );
    } else if (!feedOrder && sortMode !== 'queue') sorted.sort(byNewest);
    return sorted;
  }, [stories, storyFilter, sourceFilter, sortMode, feedOrder]);

  /** Feed position of each live story, as readers see them (only in the default newest-first, unfiltered view). */
  const feedPositions = useMemo(() => {
    const map = new Map<string, number>();
    if (sortMode !== 'newest' || storyFilter !== 'all' || sourceFilter !== 'all') return map;
    let n = 0;
    for (const s of filteredStories) {
      const scheduled = s.scheduled_publish_at && isFuture(new Date(s.scheduled_publish_at));
      if (feedOrder || (s.status === 'published' && !scheduled)) map.set(s.id, ++n);
    }
    return map;
  }, [filteredStories, sortMode, storyFilter, sourceFilter, feedOrder]);

  const availableSources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of stories) {
      const label = storySourceLabel(s);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [stories]);

  const paginatedStories = useMemo(() => {
    if (toCheck) return filteredStories;
    const startIndex = (currentPage - 1) * pageSize;
    return filteredStories.slice(startIndex, startIndex + pageSize);
  }, [filteredStories, currentPage, pageSize, toCheck]);

  const totalPages = toCheck ? 1 : Math.ceil(filteredStories.length / pageSize);

  useEffect(() => {
    if (topicId) {
      const fetchIllustrationStyle = async () => {
        const { data, error } = await supabase
          .from('topics')
          .select('illustration_style')
          .eq('id', topicId)
          .single();
        if (data && !error) setIllustrationStyle(data.illustration_style || 'editorial_illustrative');
      };
      fetchIllustrationStyle();
    }
  }, [topicId]);

  const handleGenerateIllustration = async (story: PublishedStory, model: ImageModel) => {
    if (generatingIllustrations.has(story.id)) return;
    if (!isProductOwner && (!credits || credits.credits_balance < model.credits)) {
      toast({ title: 'Insufficient Credits', description: `You need ${model.credits} credits.`, variant: 'destructive' });
      return;
    }
    setGeneratingIllustrations(prev => new Set(prev.add(story.id)));
    try {
      const result = await CreditService.generateStoryIllustration(story.id, model.id);
      if (result.success) {
        if (result.satirical_declined) toast({ title: "Standard style used", description: "This story looked too serious for satire, so it got the standard picture style instead.", duration: 8000 });
        if (result.used_fallback) {
          toast({ title: 'Picture ready (backup style)', description: `${result.fallback_reason} (Used: ${result.fallback_model})`, duration: 8000 });
        } else {
          toast({ title: 'Picture ready', description: `Used ${result.credits_used} credits with ${model.name}.` });
        }
        onRefresh();
      } else {
        toast({ title: "Couldn't make the picture", description: result.error || 'Try again.', variant: 'destructive' });
      }
    } catch (error) {
      console.error('Error generating illustration:', error);
      toast({ title: 'Error', description: "Couldn't make the picture. Try again.", variant: 'destructive' });
    } finally {
      setGeneratingIllustrations(prev => { const next = new Set(prev); next.delete(story.id); return next; });
    }
  };

  const handleAnimateIllustration = async (story: PublishedStory, quality: 'standard' | 'fast' = 'standard', customPrompt?: string) => {
    const creditCost = ANIMATION_CREDIT_COSTS[quality];
    if (!isProductOwner && (!credits || credits.credits_balance < creditCost)) {
      toast({ title: 'Insufficient Credits', description: `You need ${creditCost} credits.`, variant: 'destructive' });
      return;
    }
    setAnimatingVideos(prev => new Set(prev.add(story.id)));
    try {
      const { data, error } = await supabase.functions.invoke('animate-illustration', {
        body: { storyId: story.id, staticImageUrl: story.cover_illustration_url, quality, customPrompt }
      });
      if (error) throw error;
      if (data?.success) {
        toast({ title: 'Animation Complete!', description: `${data.resolution} video created.` });
        onRefresh();
      } else {
        toast({ title: 'Animation Failed', description: data?.error || 'Failed', variant: 'destructive' });
      }
    } catch (e) {
      console.error('Animation error:', e);
      toast({ title: 'Animation Error', description: await edgeErrorMessage(e, 'Failed to create animation'), variant: 'destructive' });
    } finally {
      setAnimatingVideos(prev => { const next = new Set(prev); next.delete(story.id); return next; });
    }
  };

  const handleDeleteIllustration = async (storyId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('delete-story-illustration', { body: { storyId } });
      if (error) throw error;
      if (data?.success) {
        setTimeout(() => onRefresh(), 500);
      } else throw new Error(data?.error || 'Failed');
    } catch (error) {
      console.error('Error deleting illustration:', error);
      throw error;
    }
  };

  const handleDeleteAnimation = async (storyId: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('delete-story-animation', { body: { storyId } });
      if (error) throw error;
      if (data?.success) {
        setTimeout(() => onRefresh(), 500);
      } else throw new Error(data?.error || 'Failed');
    } catch (error) {
      console.error('Error deleting animation:', error);
      throw error;
    }
  };

  const openStory = openStoryId ? stories.find(s => s.id === openStoryId) ?? null : null;
  const compareStory = compareId ? stories.find(s => s.id === compareId) ?? null : null;
  useEffect(() => {
    if (openStoryId && !stories.some(s => s.id === openStoryId)) setOpenStoryId(null);
  }, [openStoryId, stories]);

  const handleAssignTime = async () => {
    if (!topicId) return;
    try {
      await supabase.functions.invoke('drip-feed-scheduler', { body: { topic_id: topicId } });
      toast({ title: 'Scheduler triggered' });
      setTimeout(onRefresh, 1500);
    } catch (e) { console.error(e); }
  };

  if (stories.length === 0 && processingItems.length === 0 && !loading) {
    return (
      <div className="py-12 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-muted">
          <Eye className="h-6 w-6 text-muted-foreground" />
        </div>
        <h3 className="mb-2 text-lg font-semibold">Nothing live yet</h3>
        <p className="mb-4 text-base text-muted-foreground">Stories appear here once they're published.</p>
        <Button variant="outline" onClick={onRefresh}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>
    );
  }

  const parliamentaryCount = stories.filter(s => s.is_parliamentary).length;
  const regularCount = stories.length - parliamentaryCount;
  const allLabel = `All (${stories.length}${typeof totalPublishedCount === 'number' && totalPublishedCount > stories.length ? ` of ${totalPublishedCount}` : ''})`;
  const resetPage = () => setCurrentPage(1);

  return (
    <div className="space-y-3">
      {/* One quiet row: page indicator and one filter button */}
      {!toCheck && <div className="flex items-center justify-end gap-2">
        {totalPages > 1 && <span className="text-sm text-muted-foreground tabular-nums">Page {currentPage} of {totalPages}</span>}
        <StoryFilters
          storyFilter={storyFilter}
          onStoryFilter={(f) => { setStoryFilter(f); resetPage(); }}
          allLabel={allLabel}
          regularCount={regularCount}
          parliamentaryCount={parliamentaryCount}
          sources={availableSources}
          sourceFilter={sourceFilter}
          onSourceFilter={(s) => { setSourceFilter(s); resetPage(); }}
          sortMode={sortMode}
          onSortMode={(m) => { setSortMode(m); resetPage(); }}
          defaultSort={defaultSort}
          onRefresh={onRefresh}
          loading={loading}
        />
      </div>}

      {/* On their way: waiting, being written, or failed with a retry */}
      {(processingItems.length > 0 || landed.length > 0) && (
        <ul className="space-y-2">
          {landed.map((item) => (
            <li key={`done-${item.id}`} role="status" className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
              <Check className="h-4 w-4 shrink-0 text-pop" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-base text-muted-foreground">{item.title}</p>
                <p className="text-sm text-muted-foreground">{feedOrder ? 'Published' : 'Written'}</p>
              </div>
            </li>
          ))}
          {processingItems.map((item) => {
            const w = writingState(item);
            const failed = w.state === 'failed';
            return (
              <li key={item.id} className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
                {w.state === 'writing' ? (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden="true"><span className="live-pulse h-2 w-2 rounded-full bg-pop" /></span>
                ) : failed ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                ) : (
                  <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base text-muted-foreground">{item.article_title || item.title || 'New story'}</p>
                  <p role={failed ? 'alert' : 'status'} className={`text-sm ${failed ? 'text-destructive-ink' : 'text-muted-foreground'}`}>
                    {w.label}{w.note ? ` · ${w.note}` : ''}
                  </p>
                </div>
                {failed && (
                  <Button variant="outline" size="sm" className="min-h-11 shrink-0 text-base" onClick={() => handleRetryWriting(item.id)} disabled={retrying.has(item.id)}>
                    Retry
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => handleCancelQueueItem(item.id)}
                  disabled={cancellingQueue.has(item.id)}
                  aria-label="Cancel"
                  title="Cancel"
                >
                  {cancellingQueue.has(item.id) ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {paginatedStories.map((story) => {
        const isScheduled = Boolean(story.scheduled_publish_at && isFuture(new Date(story.scheduled_publish_at)));
        const isLive = feedOrder || (story.status === 'published' && !isScheduled);
        const isReady = !feedOrder && story.status === 'ready' && !isScheduled;
        const isDraft = story.status === 'draft';
        const storyTitle = liveHeadline(story);
        const reads = storyReads?.[story.id] ?? 0;
        const readingNow = readingNowIds.includes(story.id);
        const publishing = publishingNow.has(story.id);
        const settling = Boolean(settlingIds?.has(story.id));

        const feedPosition = feedPositions.get(story.id);
        const afterNode = feedPosition !== undefined && renderAfterFeedPosition ? renderAfterFeedPosition(feedPosition) : null;
        return (
          <React.Fragment key={story.id}>
            <DeskCard
              id={feedOrder ? `live-story-${story.id}` : undefined}
              className={leavingIds?.get(story.id) === 'publish' ? 'flow-out' : leavingIds?.get(story.id) === 'skip' ? 'skip-out' : settling ? 'settle-in opacity-60' : undefined}
              title={storyTitle}
              thumbnailUrl={story.cover_illustration_url ? (optimizeImageUrl(story.cover_illustration_url, { width: 128, height: 128, quality: 70 }) || story.cover_illustration_url) : null}
              thumbClassName={readingNow ? 'reading-ring' : undefined}
              thumbTitle={readingNow ? 'Being read now' : undefined}
              onOpen={() => (repeatOf?.has(story.id) ? setCompareId(story.id) : setOpenStoryId(story.id))}
              keepActions={publishing}
              pinActions={toCheck}
              badges={
                <>
                  {settling && (
                    <DeskBadge>
                      <span className="live-pulse h-2 w-2 rounded-full bg-pop" aria-hidden="true" />Adding picture
                    </DeskBadge>
                  )}
                  {pins[story.id] && (
                    <DeskBadge tone="primary"><Pin className="h-3.5 w-3.5" aria-hidden="true" />Pinned · {pinTimeLeft(pins[story.id]!)}</DeskBadge>
                  )}
                  {risingStoryId === story.id && <DeskBadge tone="pop">↑ Rising</DeskBadge>}
                  {isScheduled && <DeskBadge><Clock className="h-3.5 w-3.5" aria-hidden="true" />{format(new Date(story.scheduled_publish_at!), 'd MMM, HH:mm')}</DeskBadge>}
                  {isReady && <DeskBadge tone="primary">Ready</DeskBadge>}
                  {isDraft && !toCheck && <DeskBadge>Draft</DeskBadge>}
                  {!repeatOf?.has(story.id) && heldStoryTag(heldAt?.get(story.id)) && (
                    <span title={heldStoryTag(heldAt?.get(story.id))!.detail}><DeskBadge>{heldStoryTag(heldAt?.get(story.id))!.label}</DeskBadge></span>
                  )}
                  {repeatOf?.has(story.id) && (
                    <button
                      type="button"
                      className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={(e) => { e.stopPropagation(); setCompareId(story.id); }}
                      title="Compare with the live story"
                    >
                      <DeskBadge tone="warning"><Columns2 className="h-3.5 w-3.5" aria-hidden="true" />Duplicate live</DeskBadge>
                    </button>
                  )}
                </>
              }
              meta={
                <MetaLine parts={[
                  storySourceLabel(story),
                  formatDistanceToNow(new Date(story.created_at), { addSuffix: true }),
                  isLive && reads > 0 ? <span className="tabular-nums" title="Reads in the last 7 days">{reads} {reads === 1 ? 'read' : 'reads'}</span> : null,
                ]} />
              }
              footer={feedOrder && isLive && sentLine(sentFor(sendBoard, story.id)) ? (
                <p className="mt-1 text-sm text-muted-foreground">{sentLine(sentFor(sendBoard, story.id))}</p>
              ) : undefined}
              actions={toCheck ? (
                <>
                  {onSkip && <SpikeButton onClick={() => onSkip(story)} disabled={publishing} />}
                  <PublishSplitButton
                    busy={publishing}
                    icon={<Check className="mr-2 h-4 w-4" aria-hidden="true" />}
                    onPublish={() => handlePublishNow(story.id, storyTitle)}
                    onPublishWithoutPicture={story.cover_illustration_url ? undefined : () => handlePublishNow(story.id, storyTitle, { withPicture: false })}
                  />
                </>
              ) : isLive ? (
                <>
                  {onSkip && <SpikeButton label="Remove from feed" onClick={() => onSkip(story)} />}
                  <Button size="sm" variant="ghost" onClick={() => onReturnToReview(story.id)}>Unpublish</Button>
                  {feedOrder && sendBoard && (
                    <SendButton destinations={sendBoard.destinations} sent={sentFor(sendBoard, story.id)} waiting={waitingFor(sendBoard, story.id)} onSend={(to) => sendStory(story.id, to)} />
                  )}
                  {feedOrder && onPin && (
                    <PinButton
                      pinned={Boolean(pins[story.id])}
                      busy={pinningIds.has(story.id)}
                      pinnedUntil={pins[story.id]}
                      onPin={(hours) => handleQuickPin(story.id, hours)}
                    />
                  )}
                </>
              ) : (
                <>
                  {onSkip && <SpikeButton onClick={() => onSkip(story)} disabled={publishing} />}
                  <PublishSplitButton
                    label="Publish now"
                    busy={publishing}
                    icon={<Zap className="mr-2 h-4 w-4" aria-hidden="true" />}
                    onPublish={() => handlePublishNow(story.id, storyTitle)}
                    onPublishWithoutPicture={story.cover_illustration_url ? undefined : () => handlePublishNow(story.id, storyTitle, { withPicture: false })}
                  />
                </>
              )}
            />
            {afterNode}
          </React.Fragment>
        );
      })}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-1">
          <Button variant="outline" size="sm" onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))} disabled={currentPage === 1} className="px-2" aria-label="Previous page">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          {(() => {
            const pages: (number | 'ellipsis')[] = [];
            const showPages = new Set<number>();
            showPages.add(1);
            showPages.add(totalPages);
            for (let i = Math.max(1, currentPage - 1); i <= Math.min(totalPages, currentPage + 1); i++) showPages.add(i);
            const sortedPages = Array.from(showPages).sort((a, b) => a - b);
            sortedPages.forEach((page, idx) => {
              if (idx > 0 && page - sortedPages[idx - 1]! > 1) pages.push('ellipsis');
              pages.push(page);
            });
            return pages.map((item, idx) =>
              item === 'ellipsis' ? (
                <span key={`e-${idx}`} className="px-1 text-muted-foreground">…</span>
              ) : (
                <Button key={item} variant={item === currentPage ? "default" : "outline"} size="sm" onClick={() => setCurrentPage(item)} className="h-9 w-9 p-0 text-sm">{item}</Button>
              )
            );
          })()}
          <Button variant="outline" size="sm" onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))} disabled={currentPage === totalPages} className="px-2" aria-label="Next page">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {hasMorePublished && onLoadMorePublished && (
        <div className="flex justify-center pt-2">
          <Button variant="outline" size="sm" onClick={onLoadMorePublished} disabled={loadingMorePublished}>
            {loadingMorePublished ? (
              <>Loading</>
            ) : (
              'Load older stories'
            )}
          </Button>
        </div>
      )}

      <DuplicateCompareDrawer
        waiting={compareStory}
        live={compareStory ? repeatOf?.get(compareStory.id) ?? null : null}
        onOpenChange={(o) => !o && setCompareId(null)}
        {...opt("onSkip", onSkip)}
        onPublish={async (s) => { await handlePublishNow(s.id, s.title || s.headline || 'Untitled'); setCompareId(null); }}
        publishing={compareStory ? publishingNow.has(compareStory.id) : false}
      />

      <StoryDrawer
        story={openStory}
        open={!!openStory}
        onOpenChange={(o) => !o && setOpenStoryId(null)}
        sourceLabel={openStory ? storySourceLabel(openStory) : ''}
        {...opt("topicSlug", topicSlug)}
        {...opt("topicId", topicId)}
        illustrationStyle={illustrationStyle}
        generating={openStory ? generatingIllustrations.has(openStory.id) : false}
        animating={openStory ? animatingVideos.has(openStory.id) : false}
        publishing={openStory ? publishingNow.has(openStory.id) : false}
        onGenerateIllustration={(model) => openStory && handleGenerateIllustration(openStory, model)}
        onAnimate={() => openStory && setAnimationModalStory(openStory)}
        onDeleteAnimation={() => openStory ? handleDeleteAnimation(openStory.id) : Promise.resolve()}
        onDeleteIllustration={() => openStory ? handleDeleteIllustration(openStory.id) : Promise.resolve()}
        onReel={() => openStory && setReelStory(openStory)}
        onPublishNow={() => openStory && handlePublishNow(openStory.id, openStory.title || openStory.headline || 'Untitled')}
        onUnpublish={() => { if (openStory) { onReturnToReview(openStory.id); setOpenStoryId(null); } }}
        onAssignTime={handleAssignTime}
        onArchive={() => { if (openStory) { onArchive(openStory.id, openStory.title || openStory.headline || 'Untitled'); setOpenStoryId(null); } }}
        onDelete={() => { if (openStory) { onDelete(openStory.id, openStory.title || openStory.headline || 'Untitled'); setOpenStoryId(null); } }}
        onRefresh={onRefresh}
        pinnedUntil={openStory ? pins[openStory.id] ?? null : null}
        {...opt("onPin", onPin && feedOrder ? (hours: number) => openStory ? onPin(openStory.id, hours) : Promise.resolve() : undefined)}
      />

      <AnimationInstructionsModal
        isOpen={!!animationModalStory}
        onClose={() => setAnimationModalStory(null)}
        story={animationModalStory ? {
          id: animationModalStory.id,
          headline: animationModalStory.title || animationModalStory.headline,
          cover_illustration_url: animationModalStory.cover_illustration_url,
          cover_illustration_prompt: animationModalStory.cover_illustration_prompt,
          tone: null,
          animation_suggestions: animationModalStory.animation_suggestions || null,
        } : null}
        onAnimate={async ({ quality, customPrompt }) => {
          if (animationModalStory) {
            await handleAnimateIllustration(animationModalStory, quality, customPrompt);
            setAnimationModalStory(null);
          }
        }}
        isAnimating={animationModalStory ? animatingVideos.has(animationModalStory.id) : false}
        creditBalance={credits?.credits_balance}
        isAdmin={isProductOwner}
      />

      {reelStory && (
        <ReelStudioModal
          open={!!reelStory}
          onOpenChange={(o) => !o && setReelStory(null)}
          story={{
            id: reelStory.id,
            title: reelStory.title || reelStory.headline || 'Untitled',
            cover_illustration_url: reelStory.cover_illustration_url,
            slides: reelStory.slides?.map((s) => ({
              slide_number: s.slide_number,
              content: s.content,
            })) || null,
          }}
          brandName={topicSlug || 'curatr'}
          feedUrl={topicSlug ? `curatr.pro/@${topicSlug}` : 'curatr.pro'}
          sourceLabel={
            [
              reelStory.author,
              reelStory.publication_name ||
                publicationFromUrl(reelStory.source_url),
            ]
              .filter(Boolean)
              .join(' · ') || ''
          }
          featureUnlocked={isProductOwner}
        />
      )}
    </div>
  );
};
