import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { needALookCount, needALookLine } from "@/lib/sourceStatus";
import type { SourceValue } from "@/lib/sourceValue";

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

/** Sources, showing only the ones that need a look. */
export function deskLookPath(pathname: string, currentSearch: string): string {
  const params = new URLSearchParams(currentSearch);
  params.set("tab", "sources");
  params.set("sources", "attention");
  params.delete("source");
  params.delete("sourceKind");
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
  const { data: look = 0 } = useQuery({
    queryKey: ["sources-need-a-look", topicId],
    queryFn: async () => {
      const { data: rows, error } = await supabase.rpc("get_topic_source_value" as never, { p_topic_id: topicId } as never);
      if (error || !Array.isArray(rows)) return 0;
      return needALookCount((rows as unknown as SourceValue[]).map((r) => ({ ...r, kept: Number(r.kept) || 0, credits: Number(r.credits) || 0 })), Date.now());
    },
    staleTime: 5 * 60_000,
  });
  // A broken source is already counted in the sources line, so the feed notice only shows for anything else.
  const health = data?.owner_action && data.status !== "green" && !(look > 0 && data.review_source_id) ? data : null;
  if (!health && !look) return null;
  return (
    <>
      {health && (
        <div role="status" className="flex items-center justify-between gap-4 rounded-xl bg-attention-soft px-4 py-3">
          <span className="text-base">{health.owner_action}</span>
          <Button variant="outline" size="sm" onClick={() => navigate(deskReviewPath(window.location.pathname, window.location.search, health))}>Review</Button>
        </div>
      )}
      {look > 0 && (
        <div role="status" className="flex items-center justify-between gap-4 rounded-xl bg-muted px-4 py-2">
          <span className="text-base">{needALookLine(look)}</span>
          <Button variant="outline" size="sm" className="min-h-11" onClick={() => navigate(deskLookPath(window.location.pathname, window.location.search))}>Review</Button>
        </div>
      )}
    </>
  );
}
