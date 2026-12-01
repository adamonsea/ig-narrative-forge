import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface EventCluster { id: string; name: string; tags: string[]; status: "suggested" | "active" | "dismissed"; upcoming: number }

const key = (topicId: string | undefined) => ["event-clusters", topicId] as const;

/** The feed's event clusters (owner/team only, via the guarded RPC), with live upcoming counts. */
export function useEventClusters(topicId: string | undefined) {
  return useQuery({
    queryKey: key(topicId),
    enabled: Boolean(topicId),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_topic_event_clusters", { p_topic_id: topicId });
      if (error) throw error;
      return (data ?? []) as EventCluster[];
    },
  });
}

/** The one suggestion to show: the biggest suggested cluster that still has 3+ upcoming events. */
export function topSuggestion(clusters: readonly EventCluster[] | undefined): EventCluster | null {
  return [...(clusters ?? [])].filter((c) => c.status === "suggested" && c.upcoming >= 3).sort((a, b) => b.upcoming - a.upcoming)[0] ?? null;
}

export function useSetClusterStatus(topicId: string | undefined) {
  const qc = useQueryClient();
  return async (clusterId: string, status: "active" | "dismissed") => {
    qc.setQueryData<EventCluster[]>(key(topicId), (prev) => prev?.map((c) => (c.id === clusterId ? { ...c, status } : c)));
    const { error } = await (supabase.rpc as any)("set_event_cluster_status", { p_cluster_id: clusterId, p_status: status });
    if (error) qc.invalidateQueries({ queryKey: key(topicId) });
    return !error;
  };
}
