import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isSlackWebhook, skipReason, slackAlertLines, slackView, storyText } from "@/lib/slackRules";
import { deliverQueued, sendTest, type QueuedSend, type SlackFeed, type SlackStore, type SlackStory } from "../../supabase/functions/_shared/slackSend";

// A stand-in Slack: a local server that records what it is sent. Never the real Slack.
type Mode = "ok" | "gone404" | "gone410" | "hang" | "hang-once" | "bad-picture";
let server: Server, base = "", mode: Mode = "ok";
const got: { path: string; body: any }[] = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      got.push({ path: req.url ?? "", body: JSON.parse(raw || "{}") });
      if (mode === "hang" || (mode === "hang-once" && got.length === 1)) return;
      if (mode === "gone404") { res.writeHead(404); res.end("no_service"); return; }
      if (mode === "gone410") { res.writeHead(410); res.end("channel_is_archived"); return; }
      if (mode === "bad-picture" && raw.includes('"image"')) { res.writeHead(400); res.end("invalid_blocks"); return; }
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

function world() {
  const feeds = new Map<string, SlackFeed>();
  const stories = new Map<string, Story>();
  const sends: (QueuedSend & { status: string; detail: string | null })[] = [];
  const logs: { topicId: string; feed: string; reason: string }[] = [];
  const addStory = (id: string, topic: string, article: string, o: Partial<Story> = {}) => stories.set(id, {
    id, title: `Title ${id}`, live: false, topic_id: topic, topic_article_id: article,
    slides: [{ slide_number: 2, content: "Key point one." }, { slide_number: 1, content: `Headline ${id}` }],
    cover: `${SUPA}/storage/v1/object/public/visuals/story-${id}.webp`, generatedAt: "2026-12-27T10:00:00Z",
    share: `${SUPA}/storage/v1/object/public/visuals/story-${id}.jpg`,
    source: "The Argus", sourceDate: "2026-12-27T08:00:00Z", arrival: "2026-12-27T09:00:00Z", ...o,
  });
  // Mirrors the database trigger queue_story_for_slack: on becoming published, once per feed and source item, only while on.
  const publish = (id: string) => {
    const s = stories.get(id)!;
    if (s.live) return;
    s.live = true;
    if (!feeds.get(s.topic_id)?.enabled) return;
    if (sends.some((x) => x.topic_id === s.topic_id && x.topic_article_id === s.topic_article_id)) return;
    sends.push({ id: `send-${sends.length + 1}`, topic_id: s.topic_id, topic_article_id: s.topic_article_id, story_id: id, created_at: new Date(NOW).toISOString(), status: "queued", detail: null });
  };
  const unpublish = (id: string) => { stories.get(id)!.live = false; };
  const store: SlackStore = {
    async claim() { const q = sends.filter((s) => s.status === "queued"); q.forEach((s) => { s.status = "sending"; }); return q.map((s) => ({ ...s })); },
    async feed(t) { return feeds.get(t) ?? null; },
    async story(send) { return stories.get(send.story_id ?? "") ?? [...stories.values()].find((s) => s.topic_article_id === send.topic_article_id && s.live) ?? null; },
    async finish(id, status, detail) { const s = sends.find((x) => x.id === id)!; if (s.status === "sending") { s.status = status; s.detail = detail; } },
    async switchOff(t, reason) { const f = feeds.get(t)!; f.enabled = false; (f as any).off_reason = reason; },
    async logFailure(topicId, feed, reason) { logs.push({ topicId, feed, reason }); },
  };
  feeds.set(A, { name: "Eastbourne Briefing", slug: "eastbourne", webhook_url: HOOK_A, enabled: true, enabled_at: new Date(NOW - 3600_000).toISOString() });
  const deps = { siteUrl: "https://curatr.pro", supabaseUrl: SUPA, now: () => NOW, timeoutMs: 60,
    fetch: (u: string, init: RequestInit) => fetch(u.replace("https://hooks.slack.com", base), init) };
  return { feeds, stories, sends, logs, addStory, publish, unpublish, store, deps, run: () => deliverQueued(store, deps) };
}

beforeEach(() => { got.length = 0; mode = "ok"; });

describe("posting new stories to Slack", () => {
  it("publishing a story sends exactly one correctly shaped message", async () => {
    const w = world(); w.addStory("s1", A, "art1"); w.publish("s1");
    expect(await w.run()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(got).toHaveLength(1);
    expect(got[0]!.path).toBe("/services/TAAA/BAAA/secretAAAA1234");
    const blocks = got[0]!.body.blocks;
    expect(blocks.map((b: any) => b.type)).toEqual(["image", "section", "section", "context", "actions"]);
    // Slack shows no WebP: the picture sent is the JPG copy.
    expect(blocks[0].image_url).toBe(`${SUPA}/storage/v1/object/public/visuals/story-s1.jpg`);
    expect(blocks[1].text.text).toBe("*Headline s1*");
    expect(blocks[2].text.text).toBe("Key point one.");
    expect(blocks[3].elements[0].text).toBe("From The Argus");
    expect(blocks[4].elements[0]).toMatchObject({ type: "button", text: { type: "plain_text", text: "Read on Eastbourne Briefing" }, url: "https://curatr.pro/@eastbourne/story/s1" });
    expect(JSON.stringify(got[0]!.body)).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    expect(w.sends[0]).toMatchObject({ status: "sent", detail: "Sent" });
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
    w.feeds.set(B, { name: "Client B", slug: "client-b", webhook_url: HOOK_B, enabled: true, enabled_at: null });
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
    expect(w.logs).toEqual([{ topicId: A, feed: "Eastbourne Briefing", reason: "Slack says this address no longer exists" }]);
    expect(slackAlertLines(w.logs.map((l) => ({ context: l })))).toEqual(["Eastbourne Briefing, Slack: Slack says this address no longer exists"]);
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
    expect(await sendTest(w.store, A, w.deps)).toMatchObject({ ok: true });
    expect(got[0]!.path).toBe("/services/TAAA/BAAA/secretAAAA1234");
    expect(await sendTest(w.store, "no-such-feed", w.deps)).toBeNull();
    mode = "gone404";
    expect(await sendTest(w.store, A, w.deps)).toMatchObject({ ok: false, gone: true });
    expect(w.feeds.get(A)!.enabled).toBe(false);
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
    const view = slackView({ webhook_url: HOOK_A, enabled: true, off_reason: null }, [
      { id: "1", kind: "story", headline: "A headline", status: "sent", detail: "Sent", created_at: "2026-12-27T12:00:00Z" },
      { id: "2", kind: "story", headline: "Waiting", status: "queued", detail: null, created_at: "2026-12-27T12:01:00Z" },
      { id: "3", kind: "test", headline: "Test", status: "failed", detail: "Slack did not answer in time", created_at: "2026-12-27T12:02:00Z" },
    ]);
    const out = JSON.stringify(view);
    expect(out).not.toContain("hooks.slack.com");
    expect(out).not.toContain("secretAAAA");
    expect(view).toMatchObject({ connected: true, tail: "1234", enabled: true });
    expect(view.sends.map((s) => [s.headline, s.ok])).toEqual([["A headline", true], ["Test", false]]);
    expect(slackView(null, [])).toMatchObject({ connected: false, tail: null, enabled: false });
    expect(slackView({ webhook_url: HOOK_A, enabled: true, off_reason: null }, Array.from({ length: 14 }, (_, i) => ({ id: String(i), kind: "story", headline: "h", status: "sent", detail: null, created_at: "" }))).sends).toHaveLength(10);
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
    expect(got[1]!.body.blocks[0]).toMatchObject({ type: "image", image_url: `${SUPA}/storage/v1/object/public/visuals/story-p1.png` });
  });

  it("the test card carries a recent picture of the feed's own when there is one", async () => {
    const w = world();
    await sendTest({ ...w.store, testPicture: async () => `${SUPA}/storage/v1/object/public/visuals/story-x.jpg` }, A, w.deps);
    await sendTest(w.store, A, w.deps);
    expect(got[0]!.body.blocks[0]).toMatchObject({ type: "image", image_url: `${SUPA}/storage/v1/object/public/visuals/story-x.jpg` });
    expect(got[1]!.body.blocks.some((b: any) => b.type === "image")).toBe(false);
  });
});
