import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { addChannel, gatherFeed, userManagesFeed, type AddResult } from "./social.server";

async function mayManage(userId: string, topicId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return userManagesFeed(supabaseAdmin, userId, topicId);
}

/** Follow a YouTube channel on one of the caller's own feeds. */
export const addSocialChannel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ topicId: z.string().uuid(), input: z.string().trim().min(2).max(300) }).parse(v))
  .handler(async ({ data, context }): Promise<AddResult> => {
    if (!(await mayManage(context.userId, data.topicId))) return { ok: false, reason: "failed" };
    return addChannel(data.topicId, data.input, context.userId);
  });

/** The owner's Gather for the channels a feed follows. */
export const gatherSocial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ topicId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }): Promise<{ ok: boolean; read: number; added: number; reason?: string }> => {
    if (!(await mayManage(context.userId, data.topicId))) return { ok: false, read: 0, added: 0, reason: "off" };
    return gatherFeed(data.topicId);
  });
