import { SITE_URL } from "../../supabase/functions/_shared/brandConfig.ts";
import { deliverQueued, sendTest, supabaseSlackStore } from "../../supabase/functions/_shared/slackSend.ts";
import { SLACK, isSlackWebhook, slackView, type SlackSendRow, type SlackView } from "./slackRules";

export type SlackAction =
  | { action: "status" }
  | { action: "save"; webhookUrl: string }
  | { action: "toggle"; on: boolean }
  | { action: "remove" }
  | { action: "test" };
export interface SlackReply { ok: boolean; error?: string; view?: SlackView; test?: { ok: boolean; detail: string } }

const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;
const deps = () => ({ siteUrl: SITE_URL, supabaseUrl: process.env["SUPABASE_URL"] ?? "" });

/** Drains the Slack queue. Called only by the job route, which the database calls when a story is first published. */
export async function runSlackQueue() {
  return deliverQueued(supabaseSlackStore(await admin(), deps().supabaseUrl), deps());
}

/** One feed's Slack settings. The caller has already been checked against the feed; the address never leaves here. */
export async function feedSlackAction(topicId: string, a: SlackAction): Promise<SlackReply> {
  const db = await admin();
  const view = async (): Promise<SlackView> => {
    const [{ data: row }, { data: sends }] = await Promise.all([
      db.from("feed_slack").select("webhook_url, enabled, off_reason").eq("topic_id", topicId).maybeSingle(),
      db.from("feed_slack_sends").select("id, kind, headline, status, detail, created_at").eq("topic_id", topicId)
        .in("status", ["sent", "failed"]).order("created_at", { ascending: false }).limit(SLACK.listSize),
    ]);
    return slackView(row, (sends ?? []) as SlackSendRow[]);
  };
  const now = new Date().toISOString();
  if (a.action === "save") {
    const url = a.webhookUrl.trim();
    if (!isSlackWebhook(url)) return { ok: false, error: "Use an address that starts https://hooks.slack.com/services/" };
    const { error } = await db.from("feed_slack").upsert({ topic_id: topicId, webhook_url: url, enabled: true, enabled_at: now, off_reason: null }, { onConflict: "topic_id" });
    if (error) return { ok: false, error: "Not saved. Try again." };
  } else if (a.action === "toggle") {
    const { error } = await db.from("feed_slack").update(a.on ? { enabled: true, enabled_at: now, off_reason: null } : { enabled: false }).eq("topic_id", topicId);
    if (error) return { ok: false, error: "Not saved. Try again." };
  } else if (a.action === "remove") {
    const { error } = await db.from("feed_slack").delete().eq("topic_id", topicId);
    if (error) return { ok: false, error: "Not removed. Try again." };
  } else if (a.action === "test") {
    const r = await sendTest(supabaseSlackStore(db, deps().supabaseUrl), topicId, deps());
    if (!r) return { ok: false, error: "Add a Slack address first." };
    await db.from("feed_slack_sends").insert({ topic_id: topicId, kind: "test", headline: "Test", status: r.ok ? "sent" : "failed", detail: r.detail, finished_at: now });
    return { ok: true, view: await view(), test: { ok: r.ok, detail: r.detail } };
  }
  return { ok: true, view: await view() };
}
