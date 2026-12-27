import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { storySend } from "@/lib/slack.functions";
import type { SendBoard } from "@/lib/slackRules";
import { sentTime } from "@/lib/storySend";

const key = (topicId?: string) => ["story-send", topicId];

/** The Desk's "Send": this feed's destinations, where each story has gone, and one hand-picked send. */
export function useStorySend(topicId?: string) {
  const call = useServerFn(storySend);
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: key(topicId),
    enabled: Boolean(topicId),
    staleTime: 60_000,
    // A send waiting for its picture: look again until it has gone.
    refetchInterval: (q) => (q.state.data?.waiting?.length ? 10_000 : false),
    queryFn: async (): Promise<SendBoard | null> => (await call({ data: { topicId: topicId!, action: "board" } })).board ?? null,
  });
  /** Sends now; throws a plain sentence ("Already sent 14:02") when it didn't go. */
  const send = useCallback(async (storyId: string, destinationId: string) => {
    if (!topicId) return;
    const r = await call({ data: { topicId, action: "send", storyId, destinationId } });
    if (r.board) queryClient.setQueryData(key(topicId), r.board);
    if (!r.ok) throw new Error(r.alreadyAt ? `Already sent ${sentTime(r.alreadyAt)}` : r.error ?? "Not sent. Try again.");
  }, [call, queryClient, topicId]);
  return { board: data ?? null, send };
}
