import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { addBlueskyAccount, addSocialChannel } from "@/lib/social.functions";

export type ChannelAdd = { ok: true; name: string } | { ok: false; reason?: string };

/** Follow a YouTube channel (or a Bluesky account) on a feed, then refresh that feed's social sources. Never throws. */
export function useAddChannel(topicId: string) {
  const add = useServerFn(addSocialChannel);
  const addAccount = useServerFn(addBlueskyAccount);
  const client = useQueryClient();
  return useCallback(async (input: string, platform: "youtube" | "bluesky" = "youtube"): Promise<ChannelAdd> => {
    try {
      const res = await (platform === "bluesky" ? addAccount : add)({ data: { topicId, input } });
      if (!res.ok) return { ok: false, reason: res.reason };
      await client.invalidateQueries({ queryKey: ["topic-social", topicId] });
      return { ok: true, name: res.name };
    } catch { return { ok: false }; }
  }, [add, addAccount, client, topicId]);
}
