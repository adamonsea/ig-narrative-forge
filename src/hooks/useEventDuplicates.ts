import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface EventDuplicateCheck {
  event_id: string;
  other_event_id: string;
  title: string;
  other_title: string;
  start_date: string;
  start_time: string | null;
  other_start_time: string | null;
  location: string | null;
  other_location: string | null;
  source_name: string | null;
  other_source_name: string | null;
}

const key = (topicId: string | undefined) => ["event-duplicate-checks", topicId] as const;

/** Near-matching events from different sources that wait for the owner's check (guarded RPC). */
export function useEventDuplicateChecks(topicId: string | undefined) {
  return useQuery({
    queryKey: key(topicId),
    enabled: Boolean(topicId),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_event_duplicate_checks", { p_topic_id: topicId });
      if (error) throw error;
      return (data ?? []) as EventDuplicateCheck[];
    },
  });
}

export function useDecideEventDuplicate(topicId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ check, decision }: { check: EventDuplicateCheck; decision: "same" | "different" }) => {
      const { error } = await (supabase.rpc as any)("decide_event_duplicate", {
        p_topic_id: topicId, p_event_id: check.event_id, p_other_event_id: check.other_event_id, p_decision: decision,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: key(topicId) });
      void qc.invalidateQueries({ queryKey: ["whats-on", topicId] });
      void qc.invalidateQueries({ queryKey: ["events-feed", topicId] });
    },
  });
}
