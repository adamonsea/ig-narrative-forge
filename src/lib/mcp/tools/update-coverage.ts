import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { startCall } from "../gate";
import { beginWrite, logResult, ownFeed, toolFailure } from "../write";
import { settingsUrl } from "../text";
import { changeCoverage, dedupeTerms, normaliseTerm } from "@/lib/termLists";
import { recheckWaitingStories, saveCoverage } from "@/lib/feedSetup/refine";

const terms = z.array(z.string().trim().min(1).max(80)).max(50).optional();
const same = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i]);

export default defineTool({
  name: "update_coverage",
  title: "Change what a feed looks for",
  description: "Add or remove terms in a feed's two lists: More of this (stories that mention these belong) and Less of this (stories about these are left out). A term sits in one list only. Waiting stories are checked again against the new terms. With no changes it returns the current lists.",
  inputSchema: {
    feed_id: z.string().uuid().describe("A feed id from list_feeds."),
    add_more: terms.describe("Terms to add to More of this."),
    remove_more: terms.describe("Terms to take out of More of this."),
    add_less: terms.describe("Terms to add to Less of this."),
    remove_less: terms.describe("Terms to take out of Less of this."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ feed_id, add_more, remove_more, add_less, remove_less }, ctx) => {
    const changing = [add_more, remove_more, add_less, remove_less].some((l) => l?.length);
    const db = changing ? await beginWrite(ctx, "update_coverage", feed_id) : await startCall(ctx, "update_coverage");
    try {
      const feed = await ownFeed(db, feed_id, ctx);
      const { data, error } = await db.from("topics").select("keywords,negative_keywords").eq("id", feed_id).single();
      if (error || !data) throw new ToolError("Couldn't read that feed's terms. Try again.");
      const before = { more: dedupeTerms((data.keywords as string[] | null) ?? []), less: dedupeTerms((data.negative_keywords as string[] | null) ?? []) };
      const link = settingsUrl(feed.slug, "coverage");
      const show = (l: { more: string[]; less: string[] }) => `More of this: ${l.more.join(", ") || "none"}\nLess of this: ${l.less.join(", ") || "none"}`;
      if (!changing) {
        return { content: [{ type: "text", text: `${feed.name}\n${show(before)}` }], structuredContent: { feed_id, changed: false, before, after: before, coverage_url: link } };
      }
      // Every check happens before anything is saved.
      const both = (add_more ?? []).map(normaliseTerm).filter((t) => (add_less ?? []).map(normaliseTerm).includes(t));
      if (both.length) throw new ToolError(`Nothing changed. A term can only be in one list: ${both.join(", ")}.`);
      for (const [asked, list, label] of [[remove_more, before.more, "More of this"], [remove_less, before.less, "Less of this"]] as const) {
        const absent = (asked ?? []).filter((t) => !list.some((x) => normaliseTerm(x) === normaliseTerm(t)));
        if (absent.length) throw new ToolError(`Nothing changed. Not in ${label}: ${absent.join(", ")}.`);
      }
      const after = changeCoverage(before, { addMore: add_more, removeMore: remove_more, addLess: add_less, removeLess: remove_less });
      if (feed.topic_type === "keyword" && after.more.length === 0) {
        throw new ToolError("Nothing changed. This feed finds its stories by its More of this terms, so the list can't be empty.");
      }
      const patch = { ...(same(before.more, after.more) ? {} : { keywords: after.more }), ...(same(before.less, after.less) ? {} : { negative_keywords: after.less }) };
      if (!Object.keys(patch).length) {
        return { content: [{ type: "text", text: `Nothing to change.\n${show(before)}` }], structuredContent: { feed_id, changed: false, before, after: before, coverage_url: link } };
      }
      const saved = await saveCoverage(db, feed_id, patch);
      if (saved.error) throw saved.error;
      const rechecked = !(await recheckWaitingStories(db, feed_id)).error;
      await logResult(db, "update_coverage", feed_id);
      return {
        content: [{ type: "text", text: `Terms saved for ${feed.name}.${rechecked ? " Waiting stories were checked again." : " Waiting stories could not be checked again just now."}\n${show(after)}\nTo undo, pass the earlier lists back.` }],
        structuredContent: { feed_id, changed: true, before, after, waiting_stories_rechecked: rechecked, coverage_url: link },
      };
    } catch (error) { toolFailure(error); }
  },
});
