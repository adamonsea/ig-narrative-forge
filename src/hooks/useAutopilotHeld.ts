import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Which of these waiting stories Autopilot held for age (stories.autopilot_held_at),
 * mapped to when. Read under the owner's own access; an error just means no tags.
 */
export function useAutopilotHeld(storyIds: string[]): Map<string, string> {
  const ids = [...storyIds].sort();
  const { data } = useQuery({
    queryKey: ["autopilot-held", ids],
    enabled: ids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("stories")
        .select("id, autopilot_held_at")
        .in("id", ids)
        .not("autopilot_held_at", "is", null);
      if (error) return [];
      return rows ?? [];
    },
  });
  return new Map((data ?? []).flatMap((r) => (r.autopilot_held_at ? [[r.id, r.autopilot_held_at] as const] : [])));
}
