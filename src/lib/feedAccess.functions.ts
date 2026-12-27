import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { userManagesFeed } from "./social.server";

/** One signed-in answer for reader-feed controls: may this person manage this feed? */
export const canManageFeed = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ topicId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return userManagesFeed(supabaseAdmin, context.userId, data.topicId);
  });
