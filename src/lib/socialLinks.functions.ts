import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { userManagesFeed } from "./social.server";
import { checkLink, saveLink } from "./socialLinks.server";
import type { LinkCheck, LinkSave } from "./socialLinks";

async function mayManage(userId: string, topicId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return userManagesFeed(supabaseAdmin, userId, topicId);
}

/** What a pasted social link is, for one of the caller's own feeds. */
export const checkSocialLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ topicId: z.string().uuid(), input: z.string().trim().min(8).max(600) }).parse(v))
  .handler(async ({ data, context }): Promise<LinkCheck> => {
    if (!(await mayManage(context.userId, data.topicId))) return { ok: false, reason: "failed" };
    return checkLink(data.topicId, data.input, undefined, { ownerPress: true });
  });

/** Put a picked post in one of the caller's own feeds, or update the one already there. */
export const saveSocialLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    topicId: z.string().uuid(), input: z.string().trim().min(8).max(600),
    headline: z.string().trim().min(1).max(120), postedBy: z.string().trim().min(1).max(80), days: z.number().int().min(1).max(30),
    edit: z.object({ id: z.string().uuid(), changeDays: z.boolean() }).optional(),
  }).parse(v))
  .handler(async ({ data, context }): Promise<LinkSave> => {
    if (!(await mayManage(context.userId, data.topicId))) return { ok: false, reason: "failed" };
    return saveLink(data.topicId, context.userId, { input: data.input, headline: data.headline, postedBy: data.postedBy, days: data.days, ...(data.edit ? { edit: data.edit } : {}) });
  });
