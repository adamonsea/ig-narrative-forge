import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { beginWrite, logResult, ownFeed, toolFailure } from "../write";
import { archiveFeed } from "@/lib/feedSetup/refine";

export default defineTool({
  name: "archive_feed",
  title: "Archive a feed",
  description: "Archive one of the owner's feeds: it is backed up, readers lose it and it stops gathering. Nothing is deleted. Before calling, tell the owner that and get a clear yes, then pass the feed's exact name.",
  inputSchema: {
    feed_id: z.string().uuid().describe("A feed id from list_feeds."),
    confirm_name: z.string().max(120).describe("The feed's name, exactly as list_feeds shows it."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ feed_id, confirm_name }, ctx) => {
    const db = await beginWrite(ctx, "archive_feed", feed_id);
    try {
      const feed = await ownFeed(db, feed_id, ctx);
      if (confirm_name !== feed.name) throw new ToolError(`Nothing changed. The name doesn't match. To archive this feed, confirm its name exactly: ${feed.name}`);
      await archiveFeed(db, feed_id);
      await logResult(db, "archive_feed", feed_id);
      return {
        content: [{ type: "text", text: `${feed.name} is archived. It was backed up first and nothing was deleted: its stories, sources and settings are kept. Readers can't see it and it no longer gathers. It can be brought back from that backup in Curatr.` }],
        structuredContent: { feed_id, name: String(feed.name), archived: true, backed_up: true },
      };
    } catch (error) { toolFailure(error); }
  },
});
