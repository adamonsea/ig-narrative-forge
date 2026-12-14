import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

interface FeedHealth {
  status: string;
  owner_action: string | null;
  review_source_id: string | null;
  review_source_kind: string | null;
}

/** Keep the current feed link intact and add the exact source to review, when one is recorded. */
export function deskReviewPath(pathname: string, currentSearch: string, health: Pick<FeedHealth, "review_source_id" | "review_source_kind">): string {
  const params = new URLSearchParams(currentSearch);
  params.set("tab", "sources");
  params.delete("source");
  params.delete("sourceKind");
  if (health.review_source_id && (health.review_source_kind === "news" || health.review_source_kind === "events")) {
    params.set("source", health.review_source_id);
    params.set("sourceKind", health.review_source_kind);
  }
  return `${pathname}?${params.toString()}`;
}

/** One quiet line on the Desk, only when the owner's own feed needs review. */
export function DeskHealthNotice({ topicId }: { topicId: string }) {
  const navigate = useNavigate();
  const { data } = useQuery({
    queryKey: ["feed-health", topicId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_feed_health" as never, { p_topic_id: topicId } as never);
      if (error) return null;
      return ((data as unknown as FeedHealth[]) ?? [])[0] ?? null;
    },
    staleTime: 5 * 60_000,
  });
  if (!data?.owner_action || data.status === "green") return null;
  return (
    <div role="status" className="flex items-center justify-between gap-4 rounded-xl bg-attention-soft px-4 py-3">
      <span className="text-base">{data.owner_action}</span>
      <Button variant="outline" size="sm" onClick={() => navigate(deskReviewPath(window.location.pathname, window.location.search, data))}>Review</Button>
    </div>
  );
}
