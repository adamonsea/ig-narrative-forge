import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isSlackWebhook, skipReason, slackAlertLines, slackView, storyText, waitForPicture } from "@/lib/slackRules";
import { deliverQueued, sendStoryNow, sendTest, type QueuedSend, type SlackFeed, type SlackStore, type SlackStory } from "../../supabase/functions/_shared/slackSend";

// A stand-in Slack: a local server that records what it is sent. Never the real Slack.
type Mode = "ok" | "gone404" | "gone410" | "hang" | "hang-once" | "bad-picture";
let server: Server, base = "", mode: Mode = "ok";
const got: { path: string; body: any }[] = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const body = JSON.parse(raw || "{}");
      got.push({ path: req.url ?? "", body });
      if (mode === "hang" || (mode === "hang-once" && got.length === 1)) return;
      if (mode === "gone404") { res.writeHead(404); res.end("no_service"); return; }
      if (mode === "gone410") { res.writeHead(410); res.end("channel_is_archived"); return; }
      if (mode === "bad-picture" && body.blocks?.some((b: any) => b.type === "image")) { res.writeHead(400); res.end("invalid_blocks"); return; }
      res.writeHead(200); res.end("ok");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });

const SUPA = "https://db.example";
const NOW = Date.parse("2026-12-27T12:00:00Z");
const A = "feed-a", B = "feed-b";
const HOOK_A = "https://hooks.slack.com/services/TAAA/BAAA/secretAAAA1234";
const HOOK_B = "https://hooks.slack.com/services/TBBB/BBBB/secretBBBB5678";
type Story = SlackStory & { topic_id: string; topic_article_id: string };

const HOOK_A2 = "https://hooks.slack.com/services/TAAA/BAA2/secretAAA2abcd";
type Send = QueuedSend & { status: string; detail: string | null; finished_at?: string };
function world() {
  // Channels by id. A feed's first channel takes the feed's own id, so `feeds.get(A)` is feed A's channel.
  const feeds = new Map<string, SlackFeed & { off_reason?: string }>();
  const stories = new Map<string, Story>();
  const sends: Send[] = [];
  const logs: { topicId: string; feed: string; reason: string; channel?: string | null }[] = [];
  const addChannel = (id: string, topic: string, hook: string, o: Partial<SlackFeed> = {}) => feeds.set(id, {
    id, topic_id: topic, name: topic === A ? "Eastbourne Briefing" : "Client B", slug: topic === A ? "eastbourne" : "client-b",
    webhook_url: hook, enabled: true, enabled_at: new Date(NOW - 3600_000).toISOString(), mode: "auto", channel: id,
    ...o, icon: o.icon === undefined ? `${SUPA}/storage/v1/object/public/visuals/feed-${topic}.png` : o.icon,
  });
  const addStory = (id: string, topic: string, article: string, o: Partial<Story> = {}) => stories.set(id, {
    id, title: `Title ${id}`, live: false, topic_id: topic, topic_article_id: article,
    slides: [{ slide_number: 2, content: "Key point one." }, { slide_number: 1, content: `Headline ${id}` }],
    cover: `${SUPA}/storage/v1/object/public/visuals/story-${id}.webp`, generatedAt: "2026-12-27T10:00:00Z",
    share: `${SUPA}/storage/v1/object/public/visuals/story-${id}.jpg`,
    source: "The Argus", sourceDate: "2026-12-27T08:00:00Z", arrival: "2026-12-27T09:00:00Z", ...o,
  });
  const taken = (slackId: string, article: string) => sends.find((x) => x.slack_id === slackId && x.topic_article_id === article);
  // Mirrors the database trigger queue_story_for_slack: on becoming published, once per channel and source item,
  // for every switched-on channel in "Every new story" mode.
  const publish = (id: string) => {
    const s = stories.get(id)!;
    if (s.live) return;
    s.live = true;
    for (const f of feeds.values()) {
      if (f.topic_id !== s.topic_id || !f.enabled || f.mode !== "auto" || taken(f.id, s.topic_article_id)) continue;
      sends.push({ id: `send-${sends.length + 1}`, topic_id: s.topic_id, slack_id: f.id, route: "auto", topic_article_id: s.topic_article_id, story_id: id, created_at: new Date(NOW).toISOString(), status: "queued", detail: null });
    }
  };
  const unpublish = (id: string) => { stories.get(id)!.live = false; };
  const store: SlackStore = {
    async claim() { const q = sends.filter((s) => s.status === "queued"); q.forEach((s) => { s.status = "sending"; }); return q.map((s) => ({ ...s })); },
    async dest(id, topic) { const f = feeds.get(id); return f && f.topic_id === topic ? { ...f } : null; },
    async story(send) { return stories.get(send.story_id ?? "") ?? [...stories.values()].find((s) => s.topic_article_id === send.topic_article_id && s.live) ?? null; },
    async finish(id, status, detail) { const s = sends.find((x) => x.id === id)!; if (s.status === "sending") { s.status = status; s.detail = detail; s.finished_at = new Date(NOW).toISOString(); } },
    // Mirrors hold_slack_send: only a send in hand goes back to waiting.
    async hold(id) { const s = sends.find((x) => x.id === id)!; if (s.status === "sending") { s.status = "queued"; s.detail = "Waiting for the picture"; } },
    async switchOff(id, reason) { const f = feeds.get(id)!; f.enabled = false; f.off_reason = reason; },
    async logFailure(topicId, feed, reason, channel) { logs.push({ topicId, feed, reason, channel: channel ?? null }); },
    // Mirrors the unique index: one slot per channel and source item, whatever route took it.
    async claimHand(dest, storyId) {
      const s = stories.get(storyId);
      if (!s || s.topic_id !== dest.topic_id || !s.live) return null;
      const was = taken(dest.id, s.topic_article_id);
      if (was && was.status !== "failed" && was.status !== "skipped") return { already: was.status === "sent" ? was.finished_at ?? was.created_at : null, ...(was.status === "queued" ? { waiting: true } : {}) };
      const send: Send = was ?? { id: `send-${sends.length + 1}`, topic_id: s.topic_id, slack_id: dest.id, topic_article_id: s.topic_article_id, story_id: storyId, created_at: new Date(NOW).toISOString(), status: "sending", detail: null };
      send.status = "sending"; send.route = "hand";
      if (!was) sends.push(send);
      return { send: { ...send } };
    },
  };
  addChannel(A, A, HOOK_A);
  const deps = { siteUrl: "https://curatr.pro", supabaseUrl: SUPA, now: () => NOW, timeoutMs: 60,
    fetch: (u: string, init: RequestInit) => fetch(u.replace("https://hooks.slack.com", base), init) };
  const hand = (storyId: string, slackId: string, topicId: string = A) => sendStoryNow(store, { topicId, slackId, storyId }, deps);
  return { feeds, stories, sends, logs, addStory, addChannel, publish, unpublish, store, deps, hand, run: () => deliverQueued(store, deps) };
}

beforeEach(() => { got.length = 0; mode = "ok"; });

describe("posting new stories to Slack", () => {
  it("publishing a story sends exactly one correctly shaped message", async () => {
    const w = world(); w.addStory("s1", A, "art1"); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(got).toHaveLength(1);
    expect(got[0]!.path).toBe("/services/TAAA/BAAA/secretAAAA1234");
    const blocks = got[0]!.body.blocks;
    expect(blocks.map((b: any) => b.type)).toEqual(["context", "image", "section", "section", "context", "actions"]);
    expect(blocks[0]).toEqual({ type: "context", elements: [
      { type: "image", image_url: "https://curatr.pro/@eastbourne/install-icon-192.png", alt_text: "Eastbourne Briefing" },
      { type: "plain_text", text: "Eastbourne Briefing" },
    ] });
    expect(got[0]!.body.text).toBe("Eastbourne Briefing: Headline s1");
    // Slack shows no WebP: the picture sent is the JPG copy.
    expect(blocks[1].image_url).toBe(`${SUPA}/storage/v1/object/public/visuals/story-s1.jpg`);
    expect(blocks[2].text.text).toBe("*Headline s1*");
    expect(blocks[3].text.text).toBe("Key point one.");
    expect(blocks[4].elements[0].text).toBe("From The Argus");
    expect(blocks[5].elements[0]).toMatchObject({ type: "button", text: { type: "plain_text", text: "Read on Eastbourne Briefing" }, url: "https://curatr.pro/@eastbourne/story/s1" });
    expect(JSON.stringify(got[0]!.body)).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    expect(w.sends[0]).toMatchObject({ status: "sent", detail: "Sent" });
  });

  it("brands two feeds with their own icons and names, and an iconless feed with its name only", async () => {
    const w = world();
    w.addChannel(B, B, HOOK_B, { enabled_at: null });
    w.addStory("a1", A, "art-a"); w.addStory("b1", B, "art-b");
    w.publish("a1"); w.publish("b1"); await w.run();
    const a = got.find((g) => g.path.includes("TAAA"))!.body;
    const b = got.find((g) => g.path.includes("TBBB"))!.body;
    expect(a.blocks[0]).toEqual({ type: "context", elements: [
      { type: "image", image_url: "https://curatr.pro/@eastbourne/install-icon-192.png", alt_text: "Eastbourne Briefing" },
      { type: "plain_text", text: "Eastbourne Briefing" },
    ] });
    expect(b.blocks[0]).toEqual({ type: "context", elements: [
      { type: "image", image_url: "https://curatr.pro/@client-b/install-icon-192.png", alt_text: "Client B" },
      { type: "plain_text", text: "Client B" },
    ] });
    expect(a.text).toBe("Eastbourne Briefing: Headline a1");
    expect(b.text).toBe("Client B: Headline b1");

    const plain = world(); plain.feeds.get(A)!.icon = null;
    plain.addStory("no-icon", A, "art-no-icon"); plain.publish("no-icon"); await plain.run();
    const card = got.at(-1)!.body;
    expect(card.blocks[0]).toEqual({ type: "context", elements: [{ type: "plain_text", text: "Eastbourne Briefing" }] });
    expect(JSON.stringify(card.blocks[0])).not.toContain("curatr-icon");
  });

  it("publishing again, or unpublishing and republishing, sends nothing more", async () => {
    const w = world(); w.addStory("s1", A, "art1"); w.publish("s1"); await w.run();
    w.publish("s1"); await w.run();
    w.unpublish("s1"); w.publish("s1"); await w.run();
    // Returned to review and written again: a new story for the same source item.
    w.stories.delete("s1"); w.addStory("s1b", A, "art1"); w.publish("s1b"); await w.run();
    expect(got).toHaveLength(1);
    expect(w.sends).toHaveLength(1);
  });

  it("two runs at once send a story once", async () => {
    const w = world(); w.addStory("s1", A, "art1"); w.publish("s1");
    await Promise.all([w.run(), w.run()]);
    expect(got).toHaveLength(1);
  });

  it("a story over 72 hours old sends nothing", async () => {
    const w = world(); w.addStory("old", A, "art-old", { sourceDate: new Date(NOW - 73 * 3600_000).toISOString() }); w.publish("old");
    expect(await w.run()).toEqual({ sent: 0, failed: 0, skipped: 1 });
    expect(got).toHaveLength(0);
    expect(w.sends[0]).toMatchObject({ status: "skipped", detail: "Over 72 hours old" });
  });

  it("a feed with Slack off sends nothing, and one switched off after queueing is skipped", async () => {
    const w = world(); w.feeds.get(A)!.enabled = false; w.addStory("s1", A, "art1"); w.publish("s1");
    expect(w.sends).toHaveLength(0);
    w.feeds.get(A)!.enabled = true; w.addStory("s2", A, "art2"); w.publish("s2"); w.feeds.get(A)!.enabled = false;
    await w.run();
    expect(got).toHaveLength(0);
    expect(skipReason({ enabled: true, enabledAt: "2026-12-27T12:00:00Z", queuedAt: "2026-12-27T11:00:00Z", live: true, now: NOW })).toBe("Published before Slack was switched on");
  });

  it("sends only Curatr's own picture, and none when there isn't one", async () => {
    const w = world();
    w.addStory("p", A, "art-p", { cover: `${SUPA}/storage/v1/object/public/visuals/publisher-1.jpg` });
    w.addStory("n", A, "art-n", { cover: null });
    w.addStory("x", A, "art-x", { generatedAt: null });
    ["p", "n", "x"].forEach(w.publish); await w.run();
    expect(got).toHaveLength(3);
    for (const g of got) expect(g.body.blocks.some((b: any) => b.type === "image")).toBe(false);
  });

  it("each feed posts only to its own channel", async () => {
    const w = world();
    w.addChannel(B, B, HOOK_B, { enabled_at: null });
    w.addStory("a1", A, "art-a"); w.addStory("b1", B, "art-b"); w.publish("a1"); w.publish("b1"); await w.run();
    const byPath = Object.fromEntries(got.map((g) => [g.path, g.body.blocks.at(-1).elements[0].url]));
    expect(byPath).toEqual({
      "/services/TAAA/BAAA/secretAAAA1234": "https://curatr.pro/@eastbourne/story/a1",
      "/services/TBBB/BBBB/secretBBBB5678": "https://curatr.pro/@client-b/story/b1",
    });
  });

  it.each(["gone404", "gone410"] as const)("%s switches the feed's Slack off and records why", async (m) => {
    const w = world(); mode = m; w.addStory("s1", A, "art1"); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 0, failed: 1, skipped: 0 });
    expect(got).toHaveLength(1);
    expect(w.feeds.get(A)).toMatchObject({ enabled: false, off_reason: "Slack says this address no longer exists" });
    expect(w.sends[0]).toMatchObject({ status: "failed", detail: "Slack says this address no longer exists" });
    expect(w.logs).toEqual([{ topicId: A, feed: "Eastbourne Briefing", reason: "Slack says this address no longer exists", channel: A }]);
    expect(slackAlertLines(w.logs.map((l) => ({ context: l })))).toEqual(["Eastbourne Briefing, Slack #feed-a: Slack says this address no longer exists"]);
    // Off now: the next story is not queued.
    w.addStory("s2", A, "art2"); w.publish("s2"); expect(w.sends).toHaveLength(1);
  });

  it("a timeout is retried once and recorded", async () => {
    const w = world(); mode = "hang"; w.addStory("s1", A, "art1"); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 0, failed: 1, skipped: 0 });
    expect(got).toHaveLength(2);
    expect(w.sends[0]).toMatchObject({ status: "failed", detail: "Slack did not answer in time" });
    expect(w.feeds.get(A)!.enabled).toBe(true);
    expect(w.logs).toHaveLength(1);
  });

  it("a timeout followed by an answer is sent", async () => {
    const w = world(); mode = "hang-once"; w.addStory("s1", A, "art1"); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(got).toHaveLength(2);
  });

  it("a picture Slack refuses is sent again without it", async () => {
    const w = world(); mode = "bad-picture"; w.addStory("s1", A, "art1"); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(got[1]!.body.blocks.some((b: any) => b.type === "image")).toBe(false);
  });

  it("a test goes to that feed's channel only, and a gone address switches it off", async () => {
    const w = world();
    w.addChannel("a2", A, HOOK_A2);
    expect(await sendTest(w.store, A, A, w.deps)).toMatchObject({ ok: true });
    expect(got.map((g) => g.path)).toEqual(["/services/TAAA/BAAA/secretAAAA1234"]);
    expect(await sendTest(w.store, "no-such-channel", A, w.deps)).toBeNull();
    // Another feed can't test this feed's channel.
    expect(await sendTest(w.store, A, B, w.deps)).toBeNull();
    mode = "gone404";
    expect(await sendTest(w.store, A, A, w.deps)).toMatchObject({ ok: false, gone: true });
    expect(w.feeds.get(A)!.enabled).toBe(false);
    expect(w.feeds.get("a2")!.enabled).toBe(true);
  });
});

describe("the Slack address", () => {
  it("accepts only hooks.slack.com/services addresses", () => {
    expect(isSlackWebhook(HOOK_A)).toBe(true);
    for (const bad of [
      "", "hooks.slack.com/services/T/B/x", "http://hooks.slack.com/services/T/B/x", "https://hooks.slack.com/", "https://hooks.slack.com/services/",
      "https://hooks.slack.com.evil.example/services/T/B/x", "https://evil.example/services/T/B/x", "https://hooks.slack.com@evil.example/services/T/B/x",
      "https://hooks.slack.com:8443/services/T/B/x", "https://hooks.slack.com/services/T/B/x?next=https://evil.example", "https://hooks.slack.com/workflows/T/B/x",
      "https://discord.com/api/webhooks/1/x", null, 42,
    ]) expect(isSlackWebhook(bad)).toBe(false);
  });

  it("never comes back to the browser in full", () => {
    const row = { id: "c1", webhook_url: HOOK_A, enabled: true, off_reason: null, channel: "news", team_name: "Acme" };
    const view = slackView([row, { id: "c2", webhook_url: HOOK_A2, enabled: false, off_reason: null, mode: "hand" }], [
      { id: "1", kind: "story", headline: "A headline", status: "sent", detail: "Sent", created_at: "2026-12-27T12:00:00Z", slack_id: "c1" },
      { id: "2", kind: "story", headline: "Waiting", status: "queued", detail: null, created_at: "2026-12-27T12:01:00Z", slack_id: "c1" },
      { id: "3", kind: "test", headline: "Test", status: "failed", detail: "Slack did not answer in time", created_at: "2026-12-27T12:02:00Z", slack_id: "c1" },
      { id: "4", kind: "story", headline: "Other channel", status: "sent", detail: "Sent", created_at: "2026-12-27T12:03:00Z", slack_id: "c2" },
    ]);
    const out = JSON.stringify(view);
    expect(out).not.toContain("hooks.slack.com");
    expect(out).not.toContain("secretAAA");
    expect(view.channels.map((c) => [c.label, c.mode, c.enabled, c.tail])).toEqual([["#news · Acme", "auto", true, "1234"], ["Webhook …abcd", "hand", false, "abcd"]]);
    // Each channel shows only its own posts.
    expect(view.channels[0]!.sends.map((s) => [s.headline, s.ok])).toEqual([["A headline", true], ["Test", false]]);
    expect(view.channels[1]!.sends.map((s) => s.headline)).toEqual(["Other channel"]);
    expect(slackView([], [])).toMatchObject({ channels: [], canAdd: true });
    expect(slackView(Array.from({ length: 5 }, (_, i) => ({ ...row, id: `c${i}` })), []).canAdd).toBe(false);
    expect(slackView([row], Array.from({ length: 14 }, (_, i) => ({ id: String(i), kind: "story", headline: "h", status: "sent", detail: null, created_at: "", slack_id: "c1" }))).channels[0]!.sends).toHaveLength(10);
  });

  it("gives RSS and Slack the same headline and summary", () => {
    expect(storyText([{ slide_number: 2, content: "<b>Two</b>" }, { slide_number: 1, content: " One " }, { slide_number: 3, content: "Three" }], "T")).toEqual({ headline: "One", summary: "Two Three" });
    expect(storyText([], "Title only")).toEqual({ headline: "Title only", summary: "" });
  });

  it("a WebP picture with no JPG copy is left out; a PNG goes as it is", async () => {
    const w = world();
    w.addStory("w1", A, "art-w1", { share: null }); w.publish("w1");
    w.addStory("p1", A, "art-p1", { share: null, cover: `${SUPA}/storage/v1/object/public/visuals/story-p1.png` }); w.publish("p1");
    await w.run();
    expect(got).toHaveLength(2);
    expect(got[0]!.body.blocks.some((b: any) => b.type === "image")).toBe(false);
    expect(got[1]!.body.blocks[1]).toMatchObject({ type: "image", image_url: `${SUPA}/storage/v1/object/public/visuals/story-p1.png` });
  });

  it("the test card carries a recent picture of the feed's own when there is one", async () => {
    const w = world();
    await sendTest({ ...w.store, testPicture: async () => `${SUPA}/storage/v1/object/public/visuals/story-x.jpg` }, A, A, w.deps);
    await sendTest(w.store, A, A, w.deps);
    expect(got[0]!.body.blocks[0]).toMatchObject({ type: "context", elements: [
      { type: "image", image_url: "https://curatr.pro/@eastbourne/install-icon-192.png", alt_text: "Eastbourne Briefing" },
      { type: "plain_text", text: "Eastbourne Briefing" },
    ] });
    expect(got[0]!.body.blocks[1]).toMatchObject({ type: "image", image_url: `${SUPA}/storage/v1/object/public/visuals/story-x.jpg` });
    expect(got[0]!.body.text).toBe("Eastbourne Briefing: Test");
    expect(got[1]!.body.blocks.some((b: any) => b.type === "image")).toBe(false);
  });
});

describe("several channels and a hand-picked Send", () => {
  it("two channels on Every new story each get one post; Only stories I send gets nothing automatically", async () => {
    const w = world(); w.addChannel("a2", A, HOOK_A2); w.addChannel("a3", A, "https://hooks.slack.com/services/TAAA/BAA3/secretAAA3", { mode: "hand" });
    w.addStory("s1", A, "art1"); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 2, failed: 0, skipped: 0 });
    expect(got.map((g) => g.path).sort()).toEqual(["/services/TAAA/BAA2/secretAAA2abcd", "/services/TAAA/BAAA/secretAAAA1234"]);
    // Republishing sends nothing more to either.
    w.unpublish("s1"); w.publish("s1"); await w.run();
    expect(got).toHaveLength(2);
  });

  it("changing a channel's mode never sends or re-sends anything", async () => {
    const w = world(); w.addStory("s1", A, "art1"); w.publish("s1"); await w.run();
    w.feeds.get(A)!.mode = "hand"; await w.run(); w.feeds.get(A)!.mode = "auto"; await w.run();
    expect(got).toHaveLength(1);
    // Switched to hand-picked between queueing and sending: skipped, not posted.
    w.addStory("s2", A, "art2"); w.publish("s2"); w.feeds.get(A)!.mode = "hand";
    expect(await w.run()).toEqual({ sent: 0, failed: 0, skipped: 1 });
    expect(got).toHaveLength(1);
  });

  it("a hand-picked send posts once, to that channel only, and a second is refused as already sent", async () => {
    const w = world(); w.addChannel("a2", A, HOOK_A2, { mode: "hand" });
    w.addStory("s1", A, "art1", { live: true });
    expect(await w.hand("s1", "a2")).toMatchObject({ ok: true });
    expect(got.map((g) => g.path)).toEqual(["/services/TAAA/BAA2/secretAAA2abcd"]);
    expect(await w.hand("s1", "a2")).toEqual({ ok: false, already: new Date(NOW).toISOString(), detail: "Already sent" });
    expect(got).toHaveLength(1);
    // A later republish doesn't repeat it there either.
    w.feeds.get("a2")!.mode = "auto"; w.unpublish("s1"); w.publish("s1"); await w.run();
    expect(got.filter((g) => g.path.includes("BAA2"))).toHaveLength(1);
  });

  it("a story already posted automatically can't be sent to that channel again, but can go to another", async () => {
    const w = world(); w.addChannel("a2", A, HOOK_A2, { mode: "hand" });
    w.addStory("s1", A, "art1"); w.publish("s1"); await w.run();
    expect(await w.hand("s1", A)).toMatchObject({ ok: false, detail: "Already sent" });
    expect(await w.hand("s1", "a2")).toMatchObject({ ok: true });
    expect(got).toHaveLength(2);
  });

  it("a hand-picked send works for a story over 72 hours old, and one published before the channel was switched on", async () => {
    const w = world();
    w.addStory("old", A, "art-old", { live: true, sourceDate: new Date(NOW - 200 * 3600_000).toISOString(), arrival: new Date(NOW - 200 * 3600_000).toISOString() });
    expect(await w.hand("old", A)).toMatchObject({ ok: true });
    // One Autopilot left out for age can still be sent by hand.
    w.addStory("old2", A, "art-old2", { sourceDate: new Date(NOW - 80 * 3600_000).toISOString() }); w.publish("old2"); await w.run();
    expect(w.sends.at(-1)).toMatchObject({ status: "skipped" });
    expect(await w.hand("old2", A)).toMatchObject({ ok: true });
    expect(got).toHaveLength(2);
  });

  it("a hand-picked send needs a live story of that feed and a switched-on channel of that feed", async () => {
    const w = world(); w.addChannel(B, B, HOOK_B);
    w.addStory("a1", A, "art-a", { live: true }); w.addStory("draft", A, "art-d");
    expect(await w.hand("draft", A)).toMatchObject({ ok: false });
    // Feed B's channel can't be used from feed A, and feed A's story can't go to feed B's channel.
    expect(await w.hand("a1", B, A)).toMatchObject({ ok: false });
    expect(await w.hand("a1", B, B)).toMatchObject({ ok: false });
    w.feeds.get(A)!.enabled = false;
    expect(await w.hand("a1", A)).toMatchObject({ ok: false, detail: "That channel is switched off." });
    expect(got).toHaveLength(0);
  });

  it("one channel returning 404 switches off only that channel; the others still receive", async () => {
    const w = world(); w.addChannel("a2", A, HOOK_A2);
    w.addStory("s1", A, "art1"); w.publish("s1");
    const real = w.deps.fetch;
    w.deps.fetch = (u, init) => u.includes("BAAA") ? Promise.resolve(new Response("no_service", { status: 404 })) : real(u, init);
    expect(await w.run()).toEqual({ sent: 1, failed: 1, skipped: 0 });
    expect(w.feeds.get(A)).toMatchObject({ enabled: false, off_reason: "Slack says this address no longer exists" });
    expect(w.feeds.get("a2")).toMatchObject({ enabled: true });
    expect(got.map((g) => g.path)).toEqual(["/services/TAAA/BAA2/secretAAA2abcd"]);
    expect(w.logs).toHaveLength(1);
    // Next story: only the channel still on gets it.
    w.addStory("s2", A, "art2"); w.publish("s2"); await w.run();
    expect(got).toHaveLength(2);
  });
});

describe("waiting for the picture", () => {
  const at = (ms: number) => new Date(NOW + ms).toISOString();
  // A newly published story with no picture yet, and one on its way under the publisher's rules.
  const noPictureYet = (w: ReturnType<typeof world>, id: string, o: Partial<Story> = {}) =>
    w.addStory(id, A, `art-${id}`, { cover: null, generatedAt: null, share: null, picture: { expected: true, publishedAt: at(0), jobAt: null }, ...o });
  const pictureArrives = (w: ReturnType<typeof world>, id: string) => Object.assign(w.stories.get(id)!, {
    cover: `${SUPA}/storage/v1/object/public/visuals/story-${id}.webp`, generatedAt: at(0),
    share: `${SUPA}/storage/v1/object/public/visuals/story-${id}.jpg`, picture: undefined,
  });
  const images = () => got.map((g) => g.body.blocks.filter((b: any) => b.type === "image").map((b: any) => b.image_url));

  it("a picture that arrives 30 seconds after publishing: one post, with the picture", async () => {
    const w = world(); noPictureYet(w, "s1"); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 0, failed: 0, skipped: 0, held: 1 });
    expect(got).toHaveLength(0);
    expect(w.sends[0]).toMatchObject({ status: "queued", detail: "Waiting for the picture" });
    w.deps.now = () => NOW + 30_000; pictureArrives(w, "s1");
    expect(await w.run()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    await w.run();
    expect(images()).toEqual([[`${SUPA}/storage/v1/object/public/visuals/story-s1.jpg`]]);
  });

  it("a picture that never comes: one post without it, at the 3-minute limit and not before", async () => {
    const w = world(); noPictureYet(w, "s1"); w.publish("s1");
    for (const ms of [0, 60_000, 120_000, 179_000]) { w.deps.now = () => NOW + ms; expect(await w.run()).toMatchObject({ sent: 0, held: 1 }); }
    expect(got).toHaveLength(0);
    w.deps.now = () => NOW + 180_000;
    expect(await w.run()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    w.deps.now = () => NOW + 240_000; await w.run();
    expect(images()).toEqual([[]]);
  });

  it("no picture expected: sent at once", async () => {
    const w = world();
    // The owner published without a picture, or Autopilot's pictures are off.
    noPictureYet(w, "s1", { picture: { expected: false, publishedAt: at(0), jobAt: null } }); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(images()).toEqual([[]]);
  });

  it("a held story is never sent twice, even when the picture arrives right at the limit", async () => {
    const w = world(); w.addChannel("a2", A, HOOK_A2); noPictureYet(w, "s1"); w.publish("s1");
    await w.run();
    // The picture-saved wake-up and the minute check land together, at the limit.
    w.deps.now = () => NOW + 180_000; pictureArrives(w, "s1");
    await Promise.all([w.run(), w.run(), w.run()]);
    await w.run();
    expect(got.map((g) => g.path).sort()).toEqual(["/services/TAAA/BAA2/secretAAA2abcd", "/services/TAAA/BAAA/secretAAAA1234"]);
    expect(w.sends.map((s) => s.status)).toEqual(["sent", "sent"]);
  });

  it("a hand-picked send waits, then sends once; asking again while it waits adds nothing", async () => {
    const w = world(); w.addChannel("a2", A, HOOK_A2, { mode: "hand" });
    noPictureYet(w, "s1", { live: true });
    expect(await w.hand("s1", "a2")).toMatchObject({ ok: true, waiting: true });
    expect(await w.hand("s1", "a2")).toMatchObject({ ok: true, waiting: true });
    expect(got).toHaveLength(0);
    expect(w.sends).toHaveLength(1);
    w.deps.now = () => NOW + 24_000; pictureArrives(w, "s1");
    // The queue sends it, although the channel takes only hand-picked stories: the owner picked this one.
    expect(await w.run()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(images()).toEqual([[`${SUPA}/storage/v1/object/public/visuals/story-s1.jpg`]]);
    expect(await w.hand("s1", "a2")).toMatchObject({ ok: false, detail: "Already sent" });
    expect(got).toHaveLength(1);
  });

  it("waits only while a picture is really on its way", () => {
    const base = { hasPicture: false, expected: true, publishedAt: at(0), jobAt: null, now: NOW + 60_000 };
    expect(waitForPicture(base)).toBe(true);
    expect(waitForPicture({ ...base, hasPicture: true })).toBe(false);
    expect(waitForPicture({ ...base, expected: false })).toBe(false);
    expect(waitForPicture({ ...base, now: NOW + 180_000 })).toBe(false);
    // An older story with none expected, but a picture being made for it now.
    expect(waitForPicture({ ...base, expected: false, publishedAt: at(-86_400_000), jobAt: at(50_000) })).toBe(true);
    expect(waitForPicture({ ...base, publishedAt: null })).toBe(false);
  });

  it("History shows a story left out because the channel already had it", () => {
    const v = slackView(
      [{ id: "c1", webhook_url: HOOK_A, enabled: true, off_reason: null, channel: "ai-test" }],
      [{ id: "k", kind: "skip", headline: "Rewrite", status: "skipped", detail: "Already sent", created_at: at(0), slack_id: "c1" },
        { id: "q", kind: "story", headline: "Out of age", status: "skipped", detail: "Over 72 hours old", created_at: at(0), slack_id: "c1" }],
    );
    expect(v.channels[0]!.sends).toEqual([{ id: "k", at: at(0), headline: "Rewrite", test: false, ok: false, detail: "Already sent", skipped: true }]);
  });
});
