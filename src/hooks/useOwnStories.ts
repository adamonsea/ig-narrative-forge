import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { FEATURES } from "@/lib/featureFlags";

export interface OwnStoryInfo { mode: "as_written" | "summarise"; sourceName: string | null }

/**
 * The owner's own live stories on a public feed (one shared request per feed, after the cards render).
 * Flag off: no request, every story is a normal news story.
 */
export function useOwnStory(topicId: string | undefined, storyId: string): OwnStoryInfo | null {
  const { data } = useQuery({
    queryKey: ["own-stories", topicId],
    enabled: FEATURES.ownContent && Boolean(topicId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.rpc("get_topic_own_stories" as any, { p_topic_id: topicId } as any);
      const map = new Map<string, OwnStoryInfo>();
      for (const r of (data as any[] | null) ?? []) {
        map.set(r.story_id, { mode: r.own_mode === "as_written" ? "as_written" : "summarise", sourceName: r.source_name ?? null });
      }
      return map;
    },
  });
  return data?.get(storyId) ?? null;
}
