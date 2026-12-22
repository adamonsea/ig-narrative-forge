import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { FEATURES } from "@/lib/featureFlags";
import type { SocialItem, SocialSource } from "@/lib/socialSources";

export interface TopicSocial { enabled: boolean; sources: SocialSource[]; items: SocialItem[] }
const EMPTY: TopicSocial = { enabled: false, sources: [], items: [] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = supabase.rpc.bind(supabase) as any;

/** One guarded lookup for a feed's followed channels and its Shorts waiting or in the feed (Sources and the Desk). */
export function useTopicSocial(topicId: string | null | undefined) {
  const client = useQueryClient();
  const key = ["topic-social", topicId];
  const query = useQuery({
    queryKey: key,
    enabled: !!topicId && FEATURES.socialSources,
    refetchInterval: 60_000,
    queryFn: async (): Promise<TopicSocial> => {
      const { data, error } = await rpc("get_topic_social", { p_topic_id: topicId });
      if (error) throw error;
      const d = data as Partial<TopicSocial> | null;
      return d ? { enabled: d.enabled === true, sources: d.sources ?? [], items: d.items ?? [] } : EMPTY;
    },
  });
  const refresh = useCallback(() => client.invalidateQueries({ queryKey: ["topic-social", topicId] }), [client, topicId]);
  const setItemStatus = useCallback(async (id: string, status: "approved" | "skipped" | "pool") => {
    const before = client.getQueryData<TopicSocial>(key);
    if (before) client.setQueryData<TopicSocial>(key, { ...before, items: before.items.flatMap((i) => i.id !== id ? [i] : status === "skipped" ? [] : [{ ...i, status }]) });
    const { error } = await rpc("set_social_item_status", { p_item_id: id, p_status: status });
    if (error && before) client.setQueryData(key, before);
    await refresh();
    return !error;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, topicId, refresh]);
  const setSourceActive = useCallback(async (id: string, active: boolean) => {
    const { error } = await rpc("set_social_source_active", { p_source_id: id, p_active: active });
    await refresh();
    return !error;
  }, [refresh]);
  return { social: query.data ?? EMPTY, loading: query.isLoading, failed: query.isError, refresh, setItemStatus, setSourceActive };
}
