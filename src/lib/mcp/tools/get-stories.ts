import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { startCall } from "../gate";
import { ownFeed, toolFailure } from "../write";
import { liveStories, poolStories } from "../stories";

export default defineTool({
  name: "get_stories",
  title: "Stories in a feed",
  description: "List a feed's waiting stories (Story pool) and live stories, with each one's source and the More of this terms it matched. Pool rows carry a pool_id and live rows a live_id; pass each to the matching list in remove_stories.",
  inputSchema: {
    feed_id: z.string().uuid().describe("A feed id from list_feeds."),
    where: z.enum(["pool", "live", "both"]).default("both").describe("Story pool, Live now, or both."),
    limit: z.number().int().min(1).max(100).default(50).describe("How many stories from each list."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ feed_id, where, limit }, ctx) => {
    const db = await startCall(ctx, "get_stories");
    try {
      const feed = await ownFeed(db, feed_id, ctx);
      const [pool, live] = await Promise.all([
        where === "live" ? [] : poolStories(db, feed_id, { limit }),
        where === "pool" ? [] : liveStories(db, feed_id, { limit }),
      ]);
      const line = (s: { title: string; source: string; matched_terms: string[]; id: string; id_type: string }) =>
        `- ${s.title} (${s.source || "unknown source"})${s.matched_terms.length ? ` · matched: ${s.matched_terms.join(", ")}` : " · no term matched"} · ${s.id_type} ${s.id}`;
      const parts: string[] = [];
      if (where !== "live") parts.push(`Story pool (${pool.length}):`, ...pool.map(line));
      if (where !== "pool") parts.push(`Live now (${live.length}):`, ...live.map(line));
      return { content: [{ type: "text", text: `${feed.name}\n${parts.join("\n")}` }], structuredContent: { feed_id, stories: [...pool, ...live] } };
    } catch (error) { toolFailure(error); }
  },
});
