import { useState, useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, Archive, ExternalLink, TrendingDown, TrendingUp, AlertTriangle, MoreHorizontal, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Link, useNavigate } from "@/lib/router-compat";
import { CreateTopicDialog } from "@/components/CreateTopicDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FeedSafetyDialog } from "@/components/topics/FeedSafetyDialog";
import { FeedBackupsDialog } from "@/components/topics/FeedBackupsDialog";
import { InlineError, PageState } from "@/components/ui/editorial";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { FeedStatsBody, FeedStatus, type FeedCardStats } from "@/components/dashboard/FeedStatsCard";
import { readPendingBlueprint, clearPendingBlueprint, type PendingBlueprint } from "@/lib/feedBlueprint";
import { getOptimizedIconUrl } from "@/lib/brandingImageUtils";
import { ProGateDialog } from "@/components/billing/ProGateDialog";

interface Topic {
  id: string;
  name: string;
  description: string;
  topic_type: 'regional' | 'keyword';
  keywords: string[];
  region?: string | undefined;
  slug?: string | undefined;
  is_active: boolean;
  is_public: boolean;
  created_at: string;
  articles_in_arrivals?: number | undefined;
  stories_published_this_week?: number | undefined;
  visits_this_week?: number | undefined;
  visits_last_week?: number | undefined;
  articles_liked?: number | undefined;
  articles_disliked?: number | undefined;
  avg_stories_engaged?: number | undefined;
  installs_total?: number | undefined;
  registrants_total?: number | undefined;
  email_subscribers?: number | undefined;
  push_subscribers?: number | undefined;
  branding_config?: any | undefined;
  _count?: {
    articles: number;
    sources: number;
  };
}

export const TopicManager = () => {
  const navigate = useNavigate();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [publishError, setPublishError] = useState<{ topicId: string; isPublic: boolean } | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [safetyTarget, setSafetyTarget] = useState<{ id: string; name: string } | null>(null);
  const [backupsTarget, setBackupsTarget] = useState<{ id: string; name: string } | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<Topic | null>(null);
  const [proGateOpen, setProGateOpen] = useState(false);
  const [cardStats, setCardStats] = useState<Map<string, FeedCardStats>>(new Map());
  const [pendingBlueprint, setPendingBlueprint] = useState<PendingBlueprint | null>(null);

  const { user } = useAuth();

  useEffect(() => {
    if (user) {
      loadTopics();
    }
  }, [user?.id]);

  // A feed blueprint chosen on the homepage opens the wizard pre-filled.
  useEffect(() => {
    if (!user) return;
    const pending = readPendingBlueprint();
    if (!pending) return;
    setPendingBlueprint(pending);
    setShowCreateDialog(true);
    clearPendingBlueprint();
  }, [user?.id]);

  const loadTopics = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const topicsRes = await supabase
        .from('topics')
        .select('*')
        .eq('created_by', (user?.id)!)
        .eq('is_archived', false)
        .order('created_at', { ascending: false });

      if (topicsRes.error) throw topicsRes.error;

      const topicIds = (topicsRes.data || []).map(t => t.id);

      const [statsRes, subscribersRes, sourcesRes] = await Promise.all([
        supabase.rpc('get_user_dashboard_stats', { p_user_id: (user?.id)! }),
        topicIds.length > 0 ? supabase
          .from('topic_newsletter_signups')
          .select('topic_id, notification_type, push_subscription, email_verified')
          .in('topic_id', topicIds)
          .eq('is_active', true) : Promise.resolve({ data: [] }),
        topicIds.length > 0 ? supabase
          .from('content_sources')
          .select('topic_id')
          .in('topic_id', topicIds)
          .eq('is_active', true) : Promise.resolve({ data: [] })
      ]);

      const statsMap = new Map<string, any>();
      (statsRes.data || []).forEach((stat: any) => {
        statsMap.set(stat.topic_id, stat);
      });

      // Count sources per topic
      const sourceCountMap = new Map<string, number>();
      ((sourcesRes as any).data || []).forEach((s: any) => {
        sourceCountMap.set(s.topic_id, (sourceCountMap.get(s.topic_id) || 0) + 1);
      });

      const emailCounts = new Map<string, number>();
      const pushCounts = new Map<string, number>();
      const pushDevices = new Map<string, Set<string>>();
      ((subscribersRes as any).data || []).forEach((sub: any) => {
        if (sub.push_subscription) {
          // Active, distinct devices: one device with several rows counts once.
          const seen = pushDevices.get(sub.topic_id) ?? new Set<string>();
          seen.add(String(sub.push_subscription?.endpoint ?? ''));
          pushDevices.set(sub.topic_id, seen);
          pushCounts.set(sub.topic_id, seen.size);
        } else if (sub.email_verified === true) {
          // Email subscriber = active and confirmed.
          emailCounts.set(sub.topic_id, (emailCounts.get(sub.topic_id) || 0) + 1);
        }
      });

      const topicsWithStats = (topicsRes.data || []).map((topic) => {
        const stats = statsMap.get(topic.id) || {};
        return {
          ...topic,
          topic_type: topic.topic_type as 'regional' | 'keyword',
          articles_in_arrivals: Number(stats.articles_in_arrivals) || 0,
          stories_published_this_week: Number(stats.stories_published_week) || 0,
          visits_this_week: Number(stats.visits_this_week) || 0,
          visits_last_week: Number(stats.visits_last_week) || 0,
          articles_liked: Number(stats.articles_liked) || 0,
          articles_disliked: Number(stats.articles_disliked) || 0,
          avg_stories_engaged: Number(stats.avg_stories_engaged) || 0,
          installs_total: Number(stats.installs_total) || 0,
          registrants_total: Number(stats.registrants_total) || 0,
          email_subscribers: emailCounts.get(topic.id) || 0,
          push_subscribers: pushCounts.get(topic.id) || 0,
          _count: {
            articles: 0,
            sources: sourceCountMap.get(topic.id) || 0,
          }
        };
      });

      setTopics((topicsWithStats) as unknown as Topic[]);
      (supabase.rpc as any)('get_dashboard_feed_cards', { p_user_id: user?.id }).then(({ data, error }: any) => {
        if (error) { console.error('Feed card stats failed:', error); return; }
        setCardStats(new Map((data || []).map((r: FeedCardStats) => [r.topic_id, r])));
      });
    } catch (error) {
      console.error('Error loading topics:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleTopicCreated = (topicSlug: string) => {
    loadTopics();
    navigate(`/dashboard/topic/${topicSlug}`);
  };

  const setPublishState = async (topicId: string, isPublic: boolean) => {
    setPublishError(null);
    try {
      const { data, error } = await supabase.rpc('set_topic_distribution' as never, { p_topic_id: topicId, p_field: 'is_public', p_enabled: isPublic } as never);
      if (error) throw error;
      const result = data as { success?: boolean; error?: string } | null;
      if (result?.error === 'pro_required') { setProGateOpen(true); return; }
      if (!result?.success) throw new Error(result?.error || 'Not saved');
      setTopics(prev => prev.map(t => t.id === topicId ? { ...t, is_public: isPublic, is_active: isPublic } : t));
    } catch (error) {
      console.error('Error toggling publish:', error);
      setPublishError({ topicId, isPublic });
    }
  };

  const handlePublishToggle = (topic: Topic) => {
    if (topic.is_public) {
      setUnpublishTarget(topic);
    } else {
      setPublishState(topic.id, true);
    }
  };

  const handleArchiveTopic = (topicId: string, topicName: string) => {
    setSafetyTarget({ id: topicId, name: topicName });
  };

  if (loading) {
    return (
      <div className="grid gap-5" role="status" aria-label="Loading your feeds">
        {[0, 1].map((card) => (
          <div key={card} className="space-y-4 rounded-xl border border-border bg-card p-4 md:p-6">
            <div className="flex items-center gap-3"><Skeleton className="h-10 w-10 rounded-lg" /><Skeleton className="h-6 w-40" /></div>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-full max-w-lg" />
          </div>
        ))}
      </div>
    );
  }

  const getWowChange = (thisWeek: number, lastWeek: number) => {
    if (lastWeek === 0) return thisWeek > 0 ? 100 : 0;
    return Math.round(((thisWeek - lastWeek) / lastWeek) * 100);
  };

  const getAudienceBreakdown = (topic: Topic) => {
    const email = topic.email_subscribers || 0;
    const push = topic.push_subscribers || 0;
    const reg = topic.registrants_total || 0;
    const installs = topic.installs_total || 0;
    const total = email + push + reg + installs;
    if (total === 0) return { total: 0, label: 'No subscribers yet' };
    const parts: string[] = [];
    if (email > 0) parts.push(`${email} email`);
    if (push > 0) parts.push(`${push} push`);
    if (reg > 0) parts.push(`${reg} registered`);
    if (installs > 0) parts.push(`${installs} installed`);
    return { total, label: parts.join(' · ') };
  };

  return (
    <div className="space-y-6">
      {(topics.length > 0 || loadError) && (
        <div className="flex items-center justify-end">
          <Button onClick={() => setShowCreateDialog(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Create feed
          </Button>
        </div>
      )}

      <CreateTopicDialog
        open={showCreateDialog}
        onOpenChange={(next) => {
          setShowCreateDialog(next);
          if (!next) setPendingBlueprint(null);
        }}
        onTopicCreated={handleTopicCreated}
        initialName={pendingBlueprint?.blueprint.feed_title}
        initialKeywords={pendingBlueprint?.blueprint.keywords}
      />

      {loadError ? (
        <InlineError message="Couldn't load your feeds." actionLabel="Try again" onAction={() => void loadTopics()} />
      ) : topics.length === 0 ? (
        <PageState
          title="No feeds yet"
          action={
            <Button onClick={() => setShowCreateDialog(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Create feed
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5">
          {topics.map((topic) => {
            const feedIcon = getOptimizedIconUrl(topic.branding_config, 'favicon');

            return (
              <Card key={topic.id} className="relative overflow-hidden group hover:shadow-md transition-shadow duration-200 bg-card border-border">
                <CardContent className="p-4 md:p-6 space-y-4">
                  {/* Identity row: name, state, actions */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      {feedIcon ? (
                        <img
                          src={feedIcon}
                          alt={`${topic.name} favicon`}
                          className="w-10 h-10 rounded-lg flex-shrink-0 object-contain"
                        />
                      ) : (
                        <span aria-hidden="true" className="w-10 h-10 rounded-lg flex-shrink-0 flex items-center justify-center bg-muted text-muted-foreground font-semibold">
                          {topic.name.charAt(0)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-x-3 gap-y-1 flex-wrap">
                          <h3 className="text-lg font-semibold tracking-tight break-words">
                            <Link
                              to={`/dashboard/topic/${topic.slug}`}
                              aria-label={`Open ${topic.name}`}
                              className="rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 after:absolute after:inset-0 after:content-['']"
                            >
                              {topic.name}
                            </Link>
                          </h3>
                          <FeedStatus live={topic.is_public} readingNow={Number(cardStats.get(topic.id)?.reading_now) || 0} onToggle={() => handlePublishToggle(topic)} />
                        </div>
                      </div>
                    </div>

                    <div className="relative z-10 flex items-center gap-1.5 flex-shrink-0">
                      <Button asChild variant="outline" size="sm">
                        <Link to={`/feed/${topic.slug}`} aria-label={`View ${topic.name}`}>
                          <ExternalLink className="w-3 h-3 mr-1.5" />
                          <span className="hidden md:inline text-sm">View</span>
                        </Link>
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-9 w-9 p-0"
                            aria-label={`More actions for ${topic.name}`}
                            title="Feed actions"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => navigate(`/dashboard/topic/${topic.slug}/settings/extras#period-reviews`)}
                          >
                            <TrendingUp className="w-3.5 h-3.5 mr-2" />
                            Reviews
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => setBackupsTarget({ id: topic.id, name: topic.name })}
                          >
                            <ShieldCheck className="w-3.5 h-3.5 mr-2" />
                            Backups &amp; restore
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => handleArchiveTopic(topic.id, topic.name)}
                          >
                            <Archive className="w-3.5 h-3.5 mr-2" />
                            Archive
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  <FeedStatsBody stats={cardStats.get(topic.id)} topicSlug={topic.slug} topicId={topic.id} feedName={topic.name} />
                  {publishError?.topicId === topic.id && (
                    <InlineError
                      message="Couldn't change this feed's publish state."
                      actionLabel="Try again"
                      onAction={() => void setPublishState(topic.id, publishError.isPublic)}
                      className="relative z-10"
                    />
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmationDialog
        isOpen={!!unpublishTarget}
        onClose={() => setUnpublishTarget(null)}
        onConfirm={() => {
          if (unpublishTarget) setPublishState(unpublishTarget.id, false);
        }}
        title={`Take ${unpublishTarget?.name || 'this feed'} offline?`}
        description="It will no longer be visible to readers. You can publish it again at any time."
        confirmText="Take offline"
        variant="destructive"
      />

      <ProGateDialog open={proGateOpen} onOpenChange={setProGateOpen} returnTo="/dashboard" />

      {safetyTarget && (
        <FeedSafetyDialog
          open={!!safetyTarget}
          onOpenChange={(open) => !open && setSafetyTarget(null)}
          topicId={safetyTarget.id}
          topicName={safetyTarget.name}
          onArchived={() => {
            setTopics((prev) => prev.filter((t) => t.id !== safetyTarget.id));
            setSafetyTarget(null);
          }}
        />
      )}

      {backupsTarget && (
        <FeedBackupsDialog
          open={!!backupsTarget}
          onOpenChange={(open) => !open && setBackupsTarget(null)}
          topicId={backupsTarget.id}
          topicName={backupsTarget.name}
          onRestored={loadTopics}
        />
      )}
    </div>
  );
};
