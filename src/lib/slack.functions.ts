import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { feedSlackAction, slackLinkGo, slackLinkPage, storySendAction, type SendReply, type SlackReply } from "./slack.server";
import { userManagesFeed } from "./social.server";

const id = z.string().uuid();
const input = z.intersection(
  z.object({ topicId: z.string().uuid() }),
  z.discriminatedUnion("action", [
    z.object({ action: z.literal("status") }),
    z.object({ action: z.literal("save"), webhookUrl: z.string().max(300), channelId: id.optional() }),
    z.object({ action: z.literal("toggle"), channelId: id, on: z.boolean() }),
    z.object({ action: z.literal("mode"), channelId: id, mode: z.enum(["auto", "hand"]) }),
    z.object({ action: z.literal("remove"), channelId: id }),
    z.object({ action: z.literal("test"), channelId: id }),
    z.object({ action: z.literal("start"), channelId: id.optional() }),
    z.object({ action: z.literal("makeLink") }),
    z.object({ action: z.literal("cancelLink"), linkId: z.string().uuid() }),
  ]),
);

/** Read or change one feed's Slack channels. Only people who can manage that feed; anyone else gets nothing back. */
export const feedSlack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data, context }): Promise<SlackReply> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!(await userManagesFeed(supabaseAdmin, context.userId, data.topicId))) return { ok: false, error: "Not allowed" };
    const { topicId, ...action } = data;
    return feedSlackAction(topicId, action, { userId: context.userId, host: siteHost() });
  });

const sendInput = z.intersection(
  z.object({ topicId: id }),
  z.discriminatedUnion("action", [
    z.object({ action: z.literal("board") }),
    z.object({ action: z.literal("send"), storyId: id, destinationId: id }),
  ]),
);

/** "Send" on a Desk story: this feed's destinations, where stories have gone, and one hand-picked send. Feed managers only. */
export const storySend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => sendInput.parse(v))
  .handler(async ({ data, context }): Promise<SendReply> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!(await userManagesFeed(supabaseAdmin, context.userId, data.topicId))) return { ok: false, error: "Not allowed" };
    const { topicId, ...action } = data;
    return storySendAction(topicId, action);
  });

const siteHost = () => getRequestHeader("x-forwarded-host") ?? getRequestHeader("host") ?? null;
const token = z.object({ token: z.string().max(200) });

/** The public connect page. No sign-in: returns a valid link's feed name and icon, or null. Nothing else about the feed. */
export const slackLinkInfo = createServerFn({ method: "GET" })
  .inputValidator((v: unknown) => token.parse(v))
  .handler(async ({ data }) => slackLinkPage(data.token));

/** Add to Slack on the public connect page. No sign-in: the link itself is the permission, for its one feed. */
export const slackLinkStart = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => token.parse(v))
  .handler(async ({ data }) => ({ go: await slackLinkGo(data.token, siteHost()) }));
