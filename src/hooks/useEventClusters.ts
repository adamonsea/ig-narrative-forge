import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { groupArt } from "@/lib/eventGroupLook";

export interface EventCluster {
  id: string; name: string; tags: string[]; status: "suggested" | "active" | "dismissed"; upcoming: number;
  pinned: boolean; art_category: string | null; art_image_url: string | null; accent_color: string | null;
}
export type ClusterLook = Pick<EventCluster, "pinned" | "art_category" | "art_image_url" | "accent_color">;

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

/** Make or upload a group's picture (charged like other pictures when made). Returns an error line or null. */
export async function saveGroupPicture(clusterId: string, upload?: { data: string; contentType: string }): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke("story-illustrator", {
    body: upload ? { groupArt: "upload", clusterId, ...upload } : { groupArt: "generate", clusterId },
  });
  if (error || !data?.imageUrl) return (data?.error as string | undefined) ?? "Picture could not be saved. Try again.";
  return null;
}

export type LibraryPicture = { storyId: string; imageUrl: string; title: string };

/** The feed's own story pictures that fit this group. */
export function useGroupLibrary(clusterId: string) {
  return useQuery({
    queryKey: ["event-group-library", clusterId],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<LibraryPicture[]> => {
      const { data } = await supabase.functions.invoke("story-illustrator", { body: { groupArt: "library", clusterId } });
      return (data?.pictures as LibraryPicture[] | undefined) ?? [];
    },
  });
}

export async function reuseGroupPicture(clusterId: string, storyId: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke("story-illustrator", { body: { groupArt: "reuse", clusterId, storyId } });
  if (error || !data?.imageUrl) return (data?.error as string | undefined) ?? "Picture could not be saved. Try again.";
  return null;
}

export function useSetClusterStatus(topicId: string | undefined) {
  const qc = useQueryClient();
  return async (clusterId: string, status: "active" | "dismissed") => {
    qc.setQueryData<EventCluster[]>(key(topicId), (prev) => prev?.map((c) => (c.id === clusterId ? { ...c, status } : c)));
    const { error } = await (supabase.rpc as any)("set_event_cluster_status", { p_cluster_id: clusterId, p_status: status });
    if (error) qc.invalidateQueries({ queryKey: key(topicId) });
    // A Featured group with no matching category illustration gets one picture, made once.
    const c = qc.getQueryData<EventCluster[]>(key(topicId))?.find((x) => x.id === clusterId);
    if (!error && status === "active" && c && !groupArt(c)) {
      void saveGroupPicture(clusterId).then(() => qc.invalidateQueries({ queryKey: key(topicId) }));
    }
    return !error;
  };
}

export function useSetClusterLook(topicId: string | undefined) {
  const qc = useQueryClient();
  return async (clusterId: string, look: ClusterLook) => {
    qc.setQueryData<EventCluster[]>(key(topicId), (prev) => prev?.map((c) =>
      c.id === clusterId ? { ...c, ...look } : look.pinned ? { ...c, pinned: false } : c));
    const { error } = await (supabase.rpc as any)("set_event_cluster_look", {
      p_cluster_id: clusterId, p_pinned: look.pinned, p_art_category: look.art_category,
      p_art_image_url: look.art_image_url, p_accent_color: look.accent_color,
    });
    if (error) qc.invalidateQueries({ queryKey: key(topicId) });
    return !error;
  };
}

export const refreshClusters = (qc: ReturnType<typeof useQueryClient>, topicId: string | undefined) =>
  qc.invalidateQueries({ queryKey: key(topicId) });
