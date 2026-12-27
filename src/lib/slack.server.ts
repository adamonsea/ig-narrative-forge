import { SITE_URL } from "../../supabase/functions/_shared/brandConfig.ts";
import { deliverQueued, sendStoryNow, sendTest, supabaseSlackStore } from "../../supabase/functions/_shared/slackSend.ts";
import { SLACK, channelLabel, channelName, isSlackWebhook, slackView, type SendBoard, type SlackMode, type SlackRow, type SlackSendRow, type SlackView } from "./slackRules";
import { CONNECT_TEXT, finishConnect, linkInfo, makeLink, saveChannel, startConnect, startFromLink, supabaseConnectStore } from "./slackConnect";

export type SlackAction =
  | { action: "status" }
  | { action: "save"; webhookUrl: string; channelId?: string | undefined }
  | { action: "toggle"; channelId: string; on: boolean }
  | { action: "mode"; channelId: string; mode: SlackMode }
  | { action: "remove"; channelId: string }
  | { action: "test"; channelId: string }
  | { action: "start"; channelId?: string | undefined }
  | { action: "makeLink" }
  | { action: "cancelLink"; linkId: string };
export interface SlackReply {
  ok: boolean; error?: string; view?: SlackView; test?: { ok: boolean; detail: string; channelId: string };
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

/** One feed's Slack channels. The caller has already been checked against the feed; every change names the feed too, and no address leaves here. */
export async function feedSlackAction(topicId: string, a: SlackAction, who: SlackCaller): Promise<SlackReply> {
  const db = await admin();
  const connects = supabaseConnectStore(db);
  const view = async (): Promise<SlackView> => {
    const [{ data: rows }, links] = await Promise.all([
      db.from("feed_slack").select("id, webhook_url, enabled, off_reason, mode, channel, team_name, connected_by_name, connected_via, connected_at").eq("topic_id", topicId).order("connected_at", { ascending: true, nullsFirst: true }).order("created_at", { ascending: true }),
      connects.openLinks(topicId, new Date().toISOString()),
    ]);
    const list = (rows ?? []) as SlackRow[];
    const sends = (await Promise.all(list.map(async (r) => {
      const { data } = await db.from("feed_slack_sends").select("id, kind, headline, status, detail, created_at, slack_id").eq("topic_id", topicId).eq("slack_id", r.id)
        .or("status.in.(sent,failed),kind.eq.skip").order("created_at", { ascending: false }).limit(SLACK.listSize);
      return (data ?? []) as SlackSendRow[];
    }))).flat();
    return slackView(list, sends, links);
  };
  const now = new Date().toISOString();
  const one = (id: string) => ({ id, topic_id: topicId });
  if (a.action === "save") {
    const url = a.webhookUrl.trim();
    if (!isSlackWebhook(url)) return { ok: false, error: "Use an address that starts https://hooks.slack.com/services/" };
    const r = await saveChannel(db, topicId, {
      webhook_url: url, channel: null, channel_id: null, team_name: null,
      connected_by: who.userId, connected_by_name: await connects.personName(who.userId).catch(() => null), connected_via: "webhook", connected_at: now,
    }, a.channelId ?? null);
    if (r !== "saved") return { ok: false, error: r === "full" ? SLACK.full : r === "duplicate" ? SLACK.duplicate : "Not saved. Try again.", view: await view() };
  } else if (a.action === "toggle") {
    const { error } = await db.from("feed_slack").update(a.on ? { enabled: true, enabled_at: now, off_reason: null } : { enabled: false }).match(one(a.channelId));
    if (error) return { ok: false, error: "Not saved. Try again." };
  } else if (a.action === "mode") {
    // Only the mode changes: nothing is queued or re-sent.
    const { error } = await db.from("feed_slack").update({ mode: a.mode }).match(one(a.channelId));
    if (error) return { ok: false, error: "Not saved. Try again." };
  } else if (a.action === "remove") {
    const { error } = await db.from("feed_slack").delete().match(one(a.channelId));
    if (error) return { ok: false, error: "Not removed. Try again." };
  } else if (a.action === "start") {
    if (!process.env["SLACK_CLIENT_SECRET"]) return { ok: false, error: CONNECT_TEXT.notSetUp };
    if (!a.channelId) {
      const { count } = await db.from("feed_slack").select("id", { count: "exact", head: true }).eq("topic_id", topicId);
      if ((count ?? 0) >= SLACK.maxChannels) return { ok: false, error: SLACK.full };
    }
    const go = await startConnect(connects, { topicId, userId: who.userId, host: who.host, now: Date.now(), channelId: a.channelId });
    return go ? { ok: true, go } : { ok: false, error: "That didn't work. Try again." };
  } else if (a.action === "makeLink") {
    const link = await makeLink(connects, { topicId, userId: who.userId, host: who.host, now: Date.now() });
    return link ? { ok: true, link, view: await view() } : { ok: false, error: "Link not made. Try again." };
  } else if (a.action === "cancelLink") {
    if (!(await connects.cancel(a.linkId, topicId, now))) return { ok: false, error: "Link not cancelled. Try again.", view: await view() };
  } else if (a.action === "test") {
    const store = supabaseSlackStore(db, deps().supabaseUrl);
    const dest = await store.dest(a.channelId, topicId);
    const r = dest ? await sendTest(store, a.channelId, topicId, deps()) : null;
    if (!r || !dest) return { ok: false, error: "That channel is no longer connected.", view: await view() };
    await db.from("feed_slack_sends").insert({ topic_id: topicId, slack_id: dest.id, channel: dest.channel, kind: "test", headline: "Test", status: r.ok ? "sent" : "failed", detail: r.detail, finished_at: now });
    return { ok: true, view: await view(), test: { ok: r.ok, detail: r.detail, channelId: a.channelId } };
  }
  return { ok: true, view: await view() };
}

export type SendAction = { action: "board" } | { action: "send"; storyId: string; destinationId: string };
export interface SendReply { ok: boolean; error?: string; board?: SendBoard; alreadyAt?: string | null }

/**
 * "Send" on a Desk story: where this feed's published stories can be sent by hand, and where each has gone.
 * The caller has already been checked against the feed. Only switched-on Slack channels today.
 */
export async function storySendAction(topicId: string, a: SendAction): Promise<SendReply> {
  const db = await admin();
  const board = async (): Promise<SendBoard> => {
    const [{ data: rows }, { data: sent }, { data: held }] = await Promise.all([
      db.from("feed_slack").select("id, webhook_url, channel, team_name").eq("topic_id", topicId).eq("enabled", true).order("connected_at", { ascending: true, nullsFirst: true }),
      db.from("feed_slack_sends").select("story_id, slack_id, channel, finished_at, created_at").eq("topic_id", topicId).eq("kind", "story").eq("status", "sent")
        .not("story_id", "is", null).order("created_at", { ascending: false }).limit(500),
      db.from("feed_slack_sends").select("story_id, slack_id").eq("topic_id", topicId).eq("kind", "story").in("status", ["queued", "sending"])
        .not("story_id", "is", null).not("slack_id", "is", null).limit(100),
    ]);
    return {
      destinations: (rows ?? []).map((r: any) => ({ id: r.id as string, kind: "slack" as const, label: channelLabel(r) })),
      waiting: (held ?? []).map((h: any) => ({ storyId: h.story_id as string, destinationId: h.slack_id as string })),
      sent: (sent ?? []).map((s: any) => ({ storyId: s.story_id as string, destinationId: (s.slack_id ?? null) as string | null, label: channelName(s.channel), at: (s.finished_at ?? s.created_at) as string })),
    };
  };
  if (a.action === "send") {
    const r = await sendStoryNow(supabaseSlackStore(db, deps().supabaseUrl), { topicId, slackId: a.destinationId, storyId: a.storyId }, deps());
    if (!r.ok) return { ok: false, error: r.detail, ...(r.already !== undefined ? { alreadyAt: r.already } : {}), board: await board() };
  }
  return { ok: true, board: await board() };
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
