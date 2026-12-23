import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { FEATURES } from "@/lib/featureFlags";
import type { DeskLink, FeedLink } from "@/lib/socialLinks";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = supabase.rpc.bind(supabase) as any;

/** Posts the owner picked by link, for the reader feed. Asked for only on feeds with social sources switched on. */
export function useFeedLinks(topicId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["feed-links", topicId],
    enabled: !!topicId && enabled,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<FeedLink[]> => {
      const { data, error } = await rpc("get_topic_social_links", { p_topic_id: topicId });
      if (error) return [];
      return (data ?? []) as FeedLink[];
    },
  });
}

export interface TopicLinks { enabled: boolean; links: DeskLink[] }
const EMPTY: TopicLinks = { enabled: false, links: [] };

/** The Desk's view of a feed's picked posts: the live ones, with Remove and Keep. */
export function useTopicLinks(topicId: string | null | undefined) {
  const client = useQueryClient();
  const key = ["topic-social-links", topicId];
  const query = useQuery({
    queryKey: key,
    enabled: !!topicId && FEATURES.socialSources,
    refetchInterval: 60_000,
    queryFn: async (): Promise<TopicLinks> => {
      const { data, error } = await rpc("get_topic_social_links_desk", { p_topic_id: topicId });
      if (error) throw error;
      const d = data as Partial<TopicLinks> | null;
      return d ? { enabled: d.enabled === true, links: d.links ?? [] } : EMPTY;
    },
  });
  const act = useCallback(async (id: string, action: "remove" | "keep") => {
    const before = client.getQueryData<TopicLinks>(key);
    if (before) client.setQueryData<TopicLinks>(key, { ...before, links: before.links.flatMap((l) => l.id !== id ? [l] : action === "remove" ? [] : [{ ...l, reported_at: null }]) });
    const { error } = await rpc("set_social_link_status", { p_link_id: id, p_action: action });
    if (error && before) client.setQueryData(key, before);
    await client.invalidateQueries({ queryKey: ["topic-social-links", topicId] });
    return !error;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, topicId]);
  return { picked: query.data ?? EMPTY, act };
}
