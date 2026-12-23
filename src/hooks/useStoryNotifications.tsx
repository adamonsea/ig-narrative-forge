import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { existingFeedRegistration, feedIcon } from '@/lib/feedPush';
import { visitFeed } from '@/hooks/usePushSubscription';

export const useStoryNotifications = (topicId: string | undefined, topicName: string, topicSlug?: string, allowed = true) => {
  const lastNotifiedStoryId = useRef<string | null>(null);

  useEffect(() => {
    if (!topicId) return;

    // This feed's own notification registration; never asks for permission here.
    if (allowed && topicSlug) void visitFeed(topicId, topicSlug);

    // The page's own "New story" alert: only when permission is already given and the page is hidden.
    const canAlert = () => typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden;
    const showStoryNotification = async (title: string, body: string, url: string, tag: string) => {
      try {
        const reg = topicSlug ? await existingFeedRegistration(topicSlug) : null;
        const icon = topicSlug ? feedIcon(topicSlug) : undefined;
        if (reg) await reg.showNotification(title, { body, tag, data: { url }, ...(icon ? { icon } : {}) });
      } catch (err) {
        console.error('Failed to show notification', err);
      }
    };

    // Helper: verify story belongs to current topic
    const verifyStoryBelongsTopic = async (storyData: any): Promise<boolean> => {
      if (!storyData.topic_article_id) {
        // Legacy architecture - check via article
        const { data: article } = await supabase
          .from('articles')
          .select('topic_id')
          .eq('id', storyData.article_id)
          .single();
        return article?.topic_id === topicId;
      } else {
        // Multi-tenant architecture - check via topic_article
        const { data: topicArticle } = await supabase
          .from('topic_articles')
          .select('topic_id')
          .eq('id', storyData.topic_article_id)
          .single();
        return topicArticle?.topic_id === topicId;
      }
    };

    // Subscribe to new story publications
    const channel = supabase
      .channel(`story-notifications-${topicId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'stories',
          filter: `is_published=eq.true`
        },
        async (payload) => {
          const newStory = payload.new as any;
          
          // Verify story belongs to this topic
          const belongsToTopic = await verifyStoryBelongsTopic(newStory);
          
          // Check if this story belongs to this topic and we haven't notified about it
          if (belongsToTopic && newStory.id !== lastNotifiedStoryId.current && canAlert()) {
            lastNotifiedStoryId.current = newStory.id;
            
            const storyUrl = topicSlug 
              ? `${window.location.origin}/@${topicSlug}/story/${newStory.id}`
              : window.location.href;
            showStoryNotification(
              topicName,
              newStory.title || 'A new story has been published',
              storyUrl,
              newStory.id
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'stories',
          filter: `is_published=eq.true`
        },
        async (payload) => {
          const updatedStory = payload.new as any;
          const oldStory = payload.old as any;
          
          // Verify story belongs to this topic
          const belongsToTopic = await verifyStoryBelongsTopic(updatedStory);
          
          // Only notify if story was just published (status changed to published)
          if (
            belongsToTopic &&
            !oldStory.is_published && 
            updatedStory.is_published && 
            updatedStory.id !== lastNotifiedStoryId.current &&
            canAlert()
          ) {
            lastNotifiedStoryId.current = updatedStory.id;
            
            const storyUrl = topicSlug 
              ? `${window.location.origin}/@${topicSlug}/story/${updatedStory.id}`
              : window.location.href;
            showStoryNotification(
              topicName,
              updatedStory.title || 'A new story has been published',
              storyUrl,
              updatedStory.id
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [topicId, topicName, topicSlug, allowed]);
};
