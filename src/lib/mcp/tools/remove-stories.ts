import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { beginWrite, logResult, ownFeed, toolFailure } from "../write";
import { liveStories, poolStories } from "../stories";
import { missingIds } from "../text";
import { discardPoolArticles, removeLiveStories } from "@/lib/feedSetup/refine";

const ids = z.array(z.string().uuid()).max(50).optional();

export default defineTool({
  name: "remove_stories",
  title: "Remove stories",
  description: "Remove stories from a feed. pool_ids deletes waiting stories from the Story pool for good, so they are not gathered again. live_ids takes live stories out of the feed; they do not go back to the Story pool. Before calling, show the owner the titles you are about to remove and get a clear yes. Use the pool_id or live_id that get_stories gave each story.",
  inputSchema: {
    feed_id: z.string().uuid().describe("A feed id from list_feeds."),
    pool_ids: ids.describe("pool_id values from get_stories."),
    live_ids: ids.describe("live_id values from get_stories."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ feed_id, pool_ids, live_ids }, ctx) => {
    const pool = [...new Set(pool_ids ?? [])];
    const live = [...new Set(live_ids ?? [])];
    if (pool.length + live.length === 0) throw new ToolError("Choose at least one story to remove.");
    if (pool.length + live.length > 50) throw new ToolError("Remove up to 50 stories at a time.");
    const db = await beginWrite(ctx, "remove_stories", feed_id);
    try {
      const feed = await ownFeed(db, feed_id, ctx);
      // Every id is checked against this feed before anything is removed.
      const [poolRows, liveRows] = await Promise.all([
        pool.length ? poolStories(db, feed_id, { ids: pool }) : [],
        live.length ? liveStories(db, feed_id, { ids: live }) : [],
      ]);
      const badPool = missingIds(pool, poolRows.map((s) => s.id));
      const badLive = missingIds(live, liveRows.map((s) => s.id));
      if (badPool.length || badLive.length) {
        throw new ToolError(`Nothing was removed. ${[
          badPool.length ? `Not in this feed's Story pool: ${badPool.join(", ")}.` : "",
          badLive.length ? `Not live in this feed: ${badLive.join(", ")}.` : "",
        ].filter(Boolean).join(" ")} Read get_stories again and use each story's pool_id or live_id.`);
      }
      if (live.length) { const { error } = await removeLiveStories(db, live); if (error) throw error; }
      if (pool.length) { const { error } = await discardPoolArticles(db, pool, feed_id); if (error) throw error; }
      await logResult(db, "remove_stories", feed_id);
      const lines = [
        live.length ? `Taken out of ${feed.name} (${liveRows.length}):\n${liveRows.map((s) => `- ${s.title}`).join("\n")}` : "",
        pool.length ? `Deleted from the Story pool (${poolRows.length}). This is permanent and they will not be gathered again:\n${poolRows.map((s) => `- ${s.title}`).join("\n")}` : "",
      ].filter(Boolean);
      return {
        content: [{ type: "text", text: lines.join("\n") }],
        structuredContent: { feed_id, removed_live: liveRows.map((s) => ({ id: s.id, title: s.title })), deleted_pool: poolRows.map((s) => ({ id: s.id, title: s.title })), pool_deletions_permanent: true },
      };
    } catch (error) { await logResult(db, "remove_stories", feed_id, "failed").catch(() => {}); toolFailure(error); }
  },
});
