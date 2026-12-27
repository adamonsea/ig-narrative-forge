import { SITE_URL } from "../../supabase/functions/_shared/brandConfig.ts";
import { deliverQueued, sendTest, supabaseSlackStore } from "../../supabase/functions/_shared/slackSend.ts";
import { SLACK, isSlackWebhook, slackView, type SlackSendRow, type SlackView } from "./slackRules";
import { CONNECT_TEXT, finishConnect, linkInfo, makeLink, startConnect, startFromLink, supabaseConnectStore } from "./slackConnect";

export type SlackAction =
  | { action: "status" }
  | { action: "save"; webhookUrl: string }
  | { action: "toggle"; on: boolean }
  | { action: "remove" }
  | { action: "test" }
  | { action: "start" }
  | { action: "makeLink" }
  | { action: "cancelLink"; linkId: string };
export interface SlackReply {
  ok: boolean; error?: string; view?: SlackView; test?: { ok: boolean; detail: string };
  /** Slack's own Add to Slack screen for this feed. */
  go?: string;
  /** A new connect link, shown once. */
  link?: { url: string; expiresAt: string };
}
/** Who is asking, and on which site. */
export interface SlackCaller { userId: string; host: string | null }

const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;
const deps = () => ({ siteUrl: SITE_URL, supabaseUrl: process.env["SUPABASE_URL"] ?? "" });

/** Drains the Slack queue. Called only by the job route, which the database calls when a story is first published. */
export async function runSlackQueue() {
  return deliverQueued(supabaseSlackStore(await admin(), deps().supabaseUrl), deps());
}

/** One feed's Slack settings. The caller has already been checked against the feed; the address never leaves here. */
export async function feedSlackAction(topicId: string, a: SlackAction, who: SlackCaller): Promise<SlackReply> {
  const db = await admin();
  const connects = supabaseConnectStore(db);
  const view = async (): Promise<SlackView> => {
    const [{ data: row }, { data: sends }, links] = await Promise.all([
      db.from("feed_slack").select("webhook_url, enabled, off_reason, channel, team_name, connected_by_name, connected_via, connected_at").eq("topic_id", topicId).maybeSingle(),
      db.from("feed_slack_sends").select("id, kind, headline, status, detail, created_at").eq("topic_id", topicId)
        .in("status", ["sent", "failed"]).order("created_at", { ascending: false }).limit(SLACK.listSize),
      connects.openLinks(topicId, new Date().toISOString()),
    ]);
    return slackView(row, (sends ?? []) as SlackSendRow[], links);
  };
  const now = new Date().toISOString();
  if (a.action === "save") {
    const url = a.webhookUrl.trim();
    if (!isSlackWebhook(url)) return { ok: false, error: "Use an address that starts https://hooks.slack.com/services/" };
    const { error } = await db.from("feed_slack").upsert({
      topic_id: topicId, webhook_url: url, enabled: true, enabled_at: now, off_reason: null, channel: null, channel_id: null, team_name: null,
      connected_by: who.userId, connected_by_name: await connects.personName(who.userId).catch(() => null), connected_via: "webhook", connected_at: now,
    }, { onConflict: "topic_id" });
    if (error) return { ok: false, error: "Not saved. Try again." };
  } else if (a.action === "toggle") {
    const { error } = await db.from("feed_slack").update(a.on ? { enabled: true, enabled_at: now, off_reason: null } : { enabled: false }).eq("topic_id", topicId);
    if (error) return { ok: false, error: "Not saved. Try again." };
  } else if (a.action === "remove") {
    const { error } = await db.from("feed_slack").delete().eq("topic_id", topicId);
    if (error) return { ok: false, error: "Not removed. Try again." };
  } else if (a.action === "start") {
    if (!process.env["SLACK_CLIENT_SECRET"]) return { ok: false, error: CONNECT_TEXT.notSetUp };
    const go = await startConnect(connects, { topicId, userId: who.userId, host: who.host, now: Date.now() });
    return go ? { ok: true, go } : { ok: false, error: "That didn't work. Try again." };
  } else if (a.action === "makeLink") {
    const link = await makeLink(connects, { topicId, userId: who.userId, host: who.host, now: Date.now() });
    return link ? { ok: true, link, view: await view() } : { ok: false, error: "Link not made. Try again." };
  } else if (a.action === "cancelLink") {
    if (!(await connects.cancel(a.linkId, topicId, now))) return { ok: false, error: "Link not cancelled. Try again.", view: await view() };
  } else if (a.action === "test") {
    const r = await sendTest(supabaseSlackStore(db, deps().supabaseUrl), topicId, deps());
    if (!r) return { ok: false, error: "Add a Slack address first." };
    await db.from("feed_slack_sends").insert({ topic_id: topicId, kind: "test", headline: "Test", status: r.ok ? "sent" : "failed", detail: r.detail, finished_at: now });
    return { ok: true, view: await view(), test: { ok: r.ok, detail: r.detail } };
  }
  return { ok: true, view: await view() };
}

/** The public connect page: a valid link's feed name and icon, nothing else. */
export async function slackLinkPage(token: string) {
  return linkInfo(supabaseConnectStore(await admin()), token, Date.now());
}
/** Add to Slack on the public connect page: Slack's screen for that link's feed, or null when the link is no longer valid. */
export async function slackLinkGo(token: string, host: string | null) {
  if (!process.env["SLACK_CLIENT_SECRET"]) return null;
  return startFromLink(supabaseConnectStore(await admin()), token, host, Date.now());
}
/** Slack sent someone back. Returns only where to send them next; never the address or the secret. */
export async function slackCallback(q: { state: string | null; code: string | null; error: string | null }): Promise<string> {
  const r = await finishConnect(supabaseConnectStore(await admin()), { ...q, clientSecret: process.env["SLACK_CLIENT_SECRET"], siteUrl: SITE_URL, now: Date.now() });
  if (r.back.kind === "settings") return `/dashboard/topic/${encodeURIComponent(r.back.slug)}/settings/share?slack=${r.result}${r.result === "failed" ? `&why=${encodeURIComponent(r.message)}` : ""}`;
  return `/connect/slack/done?result=${r.result}${r.result === "connected" ? "" : `&why=${encodeURIComponent(r.message)}`}`;
}
