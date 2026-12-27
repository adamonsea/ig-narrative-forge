import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { startCall } from "../gate";

interface Usage { days: number; stories_written: number; pictures_made: number; picture_credits: number; credits_used: number; billing_exempt: boolean }

export default defineTool({
  name: "get_feed_usage",
  title: "Feed usage",
  description: "Show how many stories were written and pictures made on one feed over the last days, and the credits used.",
  inputSchema: {
    feed_id: z.string().uuid().describe("A feed id from list_feeds."),
    days: z.number().int().min(1).max(31).default(7).describe("How many days back to look."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ feed_id, days }, ctx) => {
    const db = await startCall(ctx, "get_feed_usage");
    const { data, error } = await db.rpc("mcp_studio_usage", { p_topic_id: feed_id, p_days: days });
    if (error) throw new ToolError(error.code === "42501" ? "That feed is not one you own." : "Couldn't load that feed's usage. Try again.");
    const u = data as unknown as Usage;
    const usage = { days: Number(u.days), stories_written: Number(u.stories_written), pictures_made: Number(u.pictures_made), picture_credits: Number(u.picture_credits), credits_used: Number(u.credits_used), billing_exempt: Boolean(u.billing_exempt) };
    const text = `Last ${usage.days} days: ${usage.stories_written} stories written, ${usage.pictures_made} pictures made (${usage.picture_credits} credits), ${usage.credits_used} credits used in all.` +
      (usage.billing_exempt ? " This account isn't charged, so no credits were taken; these are the credits the work would have used." : "");
    return { content: [{ type: "text", text }], structuredContent: { feed_id, usage } };
  },
});
