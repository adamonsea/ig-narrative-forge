import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { FeedShort } from "@/lib/socialSources";

/** Approved Shorts and Bluesky posts for the reader feed, newest first. Asked for only on feeds with social sources switched on. */
export function useFeedShorts(topicId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["feed-shorts", topicId],
    enabled: !!topicId && enabled,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<FeedShort[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("get_topic_social_items", { p_topic_id: topicId });
      if (error) return [];
      return (data ?? []) as FeedShort[];
    },
  });
}
