import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { feedSlackAction, type SlackReply } from "./slack.server";
import { userManagesFeed } from "./social.server";

const input = z.intersection(
  z.object({ topicId: z.string().uuid() }),
  z.discriminatedUnion("action", [
    z.object({ action: z.literal("status") }),
    z.object({ action: z.literal("save"), webhookUrl: z.string().max(300) }),
    z.object({ action: z.literal("toggle"), on: z.boolean() }),
    z.object({ action: z.literal("remove") }),
    z.object({ action: z.literal("test") }),
  ]),
);

/** Read or change one feed's Slack channel. Only people who can manage that feed; anyone else gets nothing back. */
export const feedSlack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data, context }): Promise<SlackReply> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!(await userManagesFeed(supabaseAdmin, context.userId, data.topicId))) return { ok: false, error: "Not allowed" };
    const { topicId, ...action } = data;
    return feedSlackAction(topicId, action);
  });
