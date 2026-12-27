import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { beginWrite, logResult, ownFeed, toolFailure } from "../write";
import { settingsUrl } from "../text";
import { PACE_LABELS, paceOf, type PaceFields } from "@/lib/autopilotPace";
import { autopilotPictureFields, saveAutopilot, savePace } from "@/lib/feedSetup/refine";

export default defineTool({
  name: "set_autopilot",
  title: "Change Autopilot settings",
  description: "Switch a feed's Autopilot off, switch Autopilot pictures on or off, or change the publishing pace (now: as soon as ready; spread: through the day; twice: twice a day). Autopilot can't be switched on here because it publishes without the owner: the owner does that in Curatr, and this tool returns the link.",
  inputSchema: {
    feed_id: z.string().uuid().describe("A feed id from list_feeds."),
    autopilot: z.enum(["off", "on"]).optional().describe("Only off is carried out. On returns the link to the feed's Autopilot settings."),
    pictures: z.enum(["on", "off"]).optional().describe("Whether Autopilot makes a picture for each story it publishes. Pictures use credits."),
    pace: z.enum(["now", "spread", "twice"]).optional().describe("How often new stories go live."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ feed_id, autopilot, pictures, pace }, ctx) => {
    if (!autopilot && !pictures && !pace) throw new ToolError("Choose something to change: autopilot, pictures or pace.");
    const db = await beginWrite(ctx, "set_autopilot", feed_id);
    try {
      const feed = await ownFeed(db, feed_id, ctx);
      const link = settingsUrl(feed.slug, "autopilot");
      const read = async () => {
        const [a, t] = await Promise.all([
          db.from("topic_automation_settings").select("automation_mode,auto_illustrate_in_holiday,auto_illustrate_enabled,scrape_frequency_hours").eq("topic_id", feed_id).maybeSingle(),
          db.from("topics").select("drip_feed_enabled,drip_release_interval_hours,drip_stories_per_release,drip_start_hour,drip_end_hour").eq("id", feed_id).single(),
        ]);
        if (a.error || t.error || !a.data || !t.data) throw new ToolError("Couldn't read that feed's Autopilot settings. Try again.");
        return { auto: a.data, pace: t.data as PaceFields };
      };
      const before = await read();
      let mode = String(before.auto.automation_mode ?? "manual");
      const notes: string[] = [];
      if (autopilot === "on" && mode !== "holiday") notes.push(`Autopilot publishes without you, so it is switched on in Curatr: ${link}`);
      if (autopilot === "off" && mode === "holiday") {
        const { error } = await saveAutopilot(db, feed_id, false, { pictures: before.auto.auto_illustrate_in_holiday ?? true, frequencyHours: before.auto.scrape_frequency_hours || 12 });
        if (error) throw error;
        mode = "auto_gather";
      }
      if (pictures) {
        const { error } = await db.from("topic_automation_settings").update({ ...autopilotPictureFields(mode, pictures === "on"), updated_at: new Date().toISOString() }).eq("topic_id", feed_id);
        if (error) throw error;
      }
      if (pace) { const { error } = await savePace(db, feed_id, pace); if (error) throw error; }
      await logResult(db, "set_autopilot", feed_id);
      const after = await read();
      const on = after.auto.automation_mode === "holiday";
      const picturesOn = after.auto.auto_illustrate_in_holiday !== false;
      const nowPace = paceOf(after.pace);
      const settings = { autopilot: on ? "on" : "off", pictures: picturesOn ? "on" : "off", pace: nowPace ?? "custom" };
      const text = [
        `${feed.name}: Autopilot ${settings.autopilot}. Autopilot pictures ${settings.pictures}. Pace: ${nowPace ? PACE_LABELS[nowPace].label : "custom"}.`,
        on ? "" : "With Autopilot off, new stories wait on the Desk for the owner.",
        picturesOn ? "" : "Autopilot makes no pictures. A story the owner publishes by hand on the Desk still gets one unless they choose Publish without picture.",
        ...notes,
      ].filter(Boolean).join("\n");
      return { content: [{ type: "text", text }], structuredContent: { feed_id, settings, autopilot_settings_url: link } };
    } catch (error) { toolFailure(error); }
  },
});
