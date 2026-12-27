import { describe, expect, it } from "vitest";
import {
  CONNECT_TEXT, SLACK_APP, connectedLine, finishConnect, hashToken, linkInfo, makeLink, redirectUriFor, startConnect, startFromLink,
  type ConnectRow, type ConnectStore, type Connection,
} from "@/lib/slackConnect";
import { slackView } from "@/lib/slackRules";

// Slack is never called: oauth.v2.access and the channel post are both stand-ins.
const SECRET = "client-secret-zz-never-shown";
const HOOK = "https://hooks.slack.com/services/TUP/BUP/secretUPUP9876";
const NOW = Date.parse("2026-12-27T12:00:00Z");
const A = "feed-a", B = "feed-b", ADAM = "user-adam";
const PREVIEW_HOST = "id-preview--65bbd18a-918e-4c43-a124-21fdf7b60408.lovable.app";

function world(slack: (body: URLSearchParams) => unknown = () => ({ ok: true, team: { name: "UP There Everywhere" }, incoming_webhook: { url: HOOK, channel: "#curatr-news", channel_id: "C123" } })) {
  const rows: ConnectRow[] = [];
  const saved = new Map<string, Connection>();
  const channels = new Map<string, (Connection & { id: string })[]>();
  const calls: { url: string; body: string }[] = [];
  const feeds = new Map([[A, { name: "Eastbourne Briefing", slug: "eastbourne", icon: "https://x/icon.png", installIcon: "https://x/icon.png" }], [B, { name: "Other Feed", slug: "other", icon: null, installIcon: null }]]);
  const store: ConnectStore = {
    async insert(r) { const row = { ...r, id: `row-${rows.length + 1}`, used_at: null, cancelled_at: null }; rows.push(row); return { ...row }; },
    async byHash(h) { const r = rows.find((x) => x.token_hash === h); return r ? { ...r } : null; },
    async byId(id) { const r = rows.find((x) => x.id === id); return r ? { ...r } : null; },
    async use(id, nowIso) { const r = rows.find((x) => x.id === id); if (!r || r.used_at || r.cancelled_at || r.expires_at <= nowIso) return false; r.used_at = nowIso; return true; },
    async cancel(id, topicId, nowIso) { const r = rows.find((x) => x.id === id && x.topic_id === topicId && x.kind === "link"); if (!r || r.used_at || r.cancelled_at) return false; r.cancelled_at = nowIso; return true; },
    async openLinks(topicId, nowIso) { return rows.filter((r) => r.topic_id === topicId && r.kind === "link" && !r.used_at && !r.cancelled_at && r.expires_at > nowIso).map((r) => ({ id: r.id, expires_at: r.expires_at })); },
    async feed(t) { return feeds.get(t) ?? null; },
    // Mirrors saveChannel: a feed's list, 5 at most, no channel twice; replacing touches that row only.
    async save(t, c, replaceId) {
      const list = channels.get(t) ?? [];
      const old = replaceId ? list.find((r) => r.id === replaceId) : undefined;
      if (list.some((r) => r !== old && r.channel_id === c.channel_id && r.team_name === c.team_name)) return "duplicate";
      if (old) { Object.assign(old, c); } else {
        if (list.length >= 5) return "full";
        list.push({ ...c, id: `ch-${t}-${list.length + 1}` });
      }
      channels.set(t, list); saved.set(t, c); return "saved";
    },
    async reopen(id) { const r = rows.find((x) => x.id === id); if (r) r.used_at = null; },
    async personName(u) { return u === ADAM ? "Adam McNaught-Davis" : null; },
  };
  const fetchStub = async (url: string, init: RequestInit) => {
    calls.push({ url, body: String(init.body ?? "") });
    if (url === SLACK_APP.accessUrl) return Response.json(slack(new URLSearchParams(String(init.body))));
    return new Response("ok", { status: 200 });
  };
  const finish = (q: { state: string | null; code?: string | null; error?: string | null; now?: number; clientSecret?: string | undefined }) =>
    finishConnect(store, { code: "code-1", error: null, clientSecret: SECRET, siteUrl: "https://curatr.pro", now: NOW, fetch: fetchStub, timeoutMs: 200, ...q });
  const stateOf = (url: string | null) => new URL(url!).searchParams.get("state")!;
  return { rows, saved, channels, calls, store, finish, stateOf };
}

describe("Add to Slack", () => {
  it("sends the person to Slack with our app, the one scope, a registered return address and a one-time state", async () => {
    const w = world();
    const url = new URL((await startConnect(w.store, { topicId: A, userId: ADAM, host: "curatr.pro", now: NOW }))!);
    expect(`${url.origin}${url.pathname}`).toBe("https://slack.com/oauth/v2/authorize");
    expect(url.searchParams.get("client_id")).toBe("12814005094659.13044102137584");
    expect(url.searchParams.get("scope")).toBe("incoming-webhook");
    expect(url.searchParams.get("redirect_uri")).toBe("https://curatr.pro/api/slack/oauth/callback");
    expect(redirectUriFor(PREVIEW_HOST)).toBe(`https://${PREVIEW_HOST}/api/slack/oauth/callback`);
    expect(redirectUriFor("evil.example")).toBe("https://curatr.pro/api/slack/oauth/callback");
    // Only a hash is kept, tied to the feed and the person, for 10 minutes.
    const state = url.searchParams.get("state")!;
    expect(w.rows[0]).toMatchObject({ kind: "state", topic_id: A, created_by: ADAM, token_hash: await hashToken(state), expires_at: new Date(NOW + 600_000).toISOString() });
    expect(JSON.stringify(w.rows)).not.toContain(state);
  });

  it("a valid state plus code saves the address and channel, and posts one connected card", async () => {
    const w = world();
    const state = w.stateOf(await startConnect(w.store, { topicId: A, userId: ADAM, host: "curatr.pro", now: NOW }));
    const r = await w.finish({ state });
    expect(r).toEqual({ result: "connected", back: { kind: "settings", slug: "eastbourne" }, message: "Connected to #curatr-news in UP There Everywhere", channel: "curatr-news", team: "UP There Everywhere" });
    expect(w.saved.get(A)).toEqual({
      webhook_url: HOOK, channel: "curatr-news", channel_id: "C123", team_name: "UP There Everywhere",
      connected_by: ADAM, connected_by_name: "Adam McNaught-Davis", connected_via: "button", connected_at: new Date(NOW).toISOString(),
    });
    expect(w.saved.has(B)).toBe(false);
    // The exchange carries the code, the secret and the same return address, to Slack only.
    const exchange = new URLSearchParams(w.calls[0]!.body);
    expect(w.calls[0]!.url).toBe("https://slack.com/api/oauth.v2.access");
    expect(Object.fromEntries(exchange)).toEqual({ client_id: SLACK_APP.clientId, client_secret: SECRET, code: "code-1", redirect_uri: "https://curatr.pro/api/slack/oauth/callback" });
    // One card, to the new channel.
    expect(w.calls.slice(1).map((c) => c.url)).toEqual([HOOK]);
    const card = JSON.parse(w.calls[1]!.body);
    expect(card.text).toBe("Eastbourne Briefing: Curatr is connected to this channel");
    expect(card.blocks[0]).toEqual({ type: "context", elements: [
      { type: "image", image_url: "https://curatr.pro/@eastbourne/install-icon-192.png", alt_text: "Eastbourne Briefing" },
      { type: "plain_text", text: "Eastbourne Briefing" },
    ] });
  });

  it("the secret and the address never appear in what comes back", async () => {
    const w = world();
    const state = w.stateOf(await startConnect(w.store, { topicId: A, userId: ADAM, host: "curatr.pro", now: NOW }));
    const out = JSON.stringify([await w.finish({ state }), await w.finish({ state: "made-up" }), slackView([{ id: "c1", ...w.saved.get(A)!, enabled: true, off_reason: null }], [])]);
    expect(out).not.toContain(SECRET);
    expect(out).not.toContain(HOOK);
    expect(out).not.toContain("secretUPUP");
    expect(w.calls.filter((c) => c.body.includes(SECRET)).map((c) => c.url)).toEqual([SLACK_APP.accessUrl]);
  });

  it("a wrong, expired or reused state is refused and saves nothing", async () => {
    const w = world();
    const start = () => startConnect(w.store, { topicId: A, userId: ADAM, host: "curatr.pro", now: NOW });
    const refused = { result: "failed", back: { kind: "unknown" }, message: CONNECT_TEXT.expired };
    expect(await w.finish({ state: null })).toEqual(refused);
    expect(await w.finish({ state: "made-up-state" })).toEqual(refused);
    expect(await w.finish({ state: w.stateOf(await start()), now: NOW + 10 * 60_000 + 1 })).toEqual(refused);
    expect(w.calls).toHaveLength(0);
    const state = w.stateOf(await start());
    expect((await w.finish({ state })).result).toBe("connected");
    w.saved.clear(); w.channels.clear();
    expect(await w.finish({ state })).toEqual(refused);
    expect(w.saved.size).toBe(0);
    // Two returns at once: one wins.
    const twice = w.stateOf(await start());
    const both = await Promise.all([w.finish({ state: twice }), w.finish({ state: twice })]);
    expect(both.map((b) => b.result).sort()).toEqual(["connected", "failed"]);
  });

  it("cancelling in Slack, or Slack refusing, saves nothing", async () => {
    const w = world();
    const state = w.stateOf(await startConnect(w.store, { topicId: A, userId: ADAM, host: "curatr.pro", now: NOW }));
    expect(await w.finish({ state, code: null, error: "access_denied" })).toEqual({ result: "cancelled", back: { kind: "settings", slug: "eastbourne" }, message: CONNECT_TEXT.cancelled });
    expect(w.saved.size).toBe(0);
    expect(w.calls).toHaveLength(0);
    for (const reply of [{ ok: false, error: "invalid_code" }, { ok: true }, { ok: true, incoming_webhook: { url: "https://evil.example/services/x" } }]) {
      const bad = world(() => reply);
      const s = bad.stateOf(await startConnect(bad.store, { topicId: A, userId: ADAM, host: "curatr.pro", now: NOW }));
      expect((await bad.finish({ state: s })).result).toBe("failed");
      expect(bad.saved.size).toBe(0);
    }
    const noSecret = world();
    const s = noSecret.stateOf(await startConnect(noSecret.store, { topicId: A, userId: ADAM, host: "curatr.pro", now: NOW }));
    expect(await noSecret.finish({ state: s, clientSecret: undefined })).toMatchObject({ result: "failed", message: CONNECT_TEXT.notSetUp });
    expect(noSecret.calls).toHaveLength(0);
  });
});

describe("connect links", () => {
  const link = async (w: ReturnType<typeof world>, topicId = A) => {
    const made = (await makeLink(w.store, { topicId, userId: ADAM, host: "curatr.pro", now: NOW }))!;
    return { ...made, token: made.url.split("/").pop()! };
  };

  it("is for one feed, lasts 7 days, and only its hash is stored", async () => {
    const w = world();
    const l = await link(w);
    expect(l.url).toBe(`https://curatr.pro/connect/slack/${l.token}`);
    expect(l.expiresAt).toBe(new Date(NOW + 7 * 86_400_000).toISOString());
    expect(w.rows[0]).toMatchObject({ kind: "link", topic_id: A, token_hash: await hashToken(l.token) });
    expect(JSON.stringify(w.rows)).not.toContain(l.token);
    expect(await w.store.openLinks(A, new Date(NOW).toISOString())).toEqual([{ id: "row-1", expires_at: l.expiresAt }]);
    expect(await w.store.openLinks(B, new Date(NOW).toISOString())).toEqual([]);
  });

  it("the page shows the feed's name and icon and nothing else", async () => {
    const w = world();
    const l = await link(w);
    expect(await linkInfo(w.store, l.token, NOW)).toEqual({ feedName: "Eastbourne Briefing", icon: "https://x/icon.png" });
    expect(await linkInfo(w.store, "made-up", NOW)).toBeNull();
    expect(await linkInfo(w.store, "", NOW)).toBeNull();
  });

  it("works once, connects only its own feed, and is marked used", async () => {
    const w = world();
    const l = await link(w);
    const r = await w.finish({ state: w.stateOf(await startFromLink(w.store, l.token, "curatr.pro", NOW + 1000)), now: NOW + 2000 });
    expect(r).toMatchObject({ result: "connected", back: { kind: "link" } });
    expect([...w.saved.keys()]).toEqual([A]);
    expect(w.saved.get(A)).toMatchObject({ connected_via: "link", connected_by: null, connected_by_name: null, channel: "curatr-news" });
    expect(slackView([{ id: "c1", ...w.saved.get(A)!, enabled: true, off_reason: null }], []).channels[0]).toMatchObject({ label: "#curatr-news · UP There Everywhere", channel: "curatr-news", team: "UP There Everywhere", via: "link", by: null });
    // Used: the page and the button both refuse it now.
    expect(await linkInfo(w.store, l.token, NOW + 3000)).toBeNull();
    expect(await startFromLink(w.store, l.token, "curatr.pro", NOW + 3000)).toBeNull();
    expect(await w.store.openLinks(A, new Date(NOW + 3000).toISOString())).toEqual([]);
  });

  it("expired and cancelled links are refused, even with a state started before", async () => {
    const w = world();
    const old = await link(w);
    expect(await linkInfo(w.store, old.token, NOW + 7 * 86_400_000 + 1)).toBeNull();
    expect(await startFromLink(w.store, old.token, "curatr.pro", NOW + 7 * 86_400_000 + 1)).toBeNull();
    const l = await link(w);
    const state = w.stateOf(await startFromLink(w.store, l.token, "curatr.pro", NOW));
    // A manager of another feed can't cancel it; its own manager can.
    expect(await w.store.cancel(w.rows.find((r) => r.kind === "link" && !r.used_at && r.id !== "row-1")!.id, B, new Date(NOW).toISOString())).toBe(false);
    expect(await w.store.cancel("row-2", A, new Date(NOW).toISOString())).toBe(true);
    expect(await linkInfo(w.store, l.token, NOW)).toBeNull();
    expect(await w.finish({ state })).toMatchObject({ result: "failed", message: CONNECT_TEXT.invalidLink });
    expect(w.saved.size).toBe(0);
    expect(w.calls).toHaveLength(0);
  });

  it("cancelling in Slack leaves the link usable; two finishes at once connect once", async () => {
    const w = world();
    const l = await link(w);
    const first = w.stateOf(await startFromLink(w.store, l.token, "curatr.pro", NOW));
    expect((await w.finish({ state: first, code: null, error: "access_denied" })).result).toBe("cancelled");
    expect(await linkInfo(w.store, l.token, NOW)).not.toBeNull();
    const s1 = w.stateOf(await startFromLink(w.store, l.token, "curatr.pro", NOW));
    const s2 = w.stateOf(await startFromLink(w.store, l.token, "curatr.pro", NOW));
    const both = await Promise.all([w.finish({ state: s1 }), w.finish({ state: s2 })]);
    expect(both.map((b) => b.result).sort()).toEqual(["connected", "failed"]);
  });

  it("a link for feed A can never connect feed B", async () => {
    const w = world();
    const l = await link(w, A);
    await w.finish({ state: w.stateOf(await startFromLink(w.store, l.token, "curatr.pro", NOW)) });
    expect(w.saved.has(B)).toBe(false);
    // A state row tampered to point a feed-A link at feed B is refused.
    const lb = await link(w, A);
    const state = w.stateOf(await startFromLink(w.store, lb.token, "curatr.pro", NOW));
    w.rows.find((r) => r.kind === "state" && !r.used_at)!.topic_id = B;
    expect((await w.finish({ state })).result).toBe("failed");
    expect(w.saved.has(B)).toBe(false);
  });
});

describe("the card's wording", () => {
  it("says where it posts", () => {
    expect(connectedLine("curatr-news", "UP There Everywhere")).toBe("Connected to #curatr-news in UP There Everywhere");
    expect(connectedLine("#general", null)).toBe("Connected to #general");
  });

  it("uses the feed name only when the feed has no install icon", async () => {
    const w = world();
    const state = w.stateOf(await startConnect(w.store, { topicId: B, userId: ADAM, host: "curatr.pro", now: NOW }));
    expect((await w.finish({ state })).result).toBe("connected");
    const card = JSON.parse(w.calls[1]!.body);
    expect(card.text).toBe("Other Feed: Curatr is connected to this channel");
    expect(card.blocks[0]).toEqual({ type: "context", elements: [{ type: "plain_text", text: "Other Feed" }] });
    expect(JSON.stringify(card.blocks[0])).not.toContain("curatr-icon");
  });
});

describe("several channels per feed", () => {
  const hook = (n: number) => ({ ok: true, team: { name: "Acme" }, incoming_webhook: { url: `https://hooks.slack.com/services/TAC/BAC/secret${n}`, channel: `#c${n}`, channel_id: `C${n}` } });
  const add = async (w: ReturnType<typeof world>, topic = A, channelId?: string) =>
    w.finish({ state: w.stateOf(await startConnect(w.store, { topicId: topic, userId: ADAM, host: "curatr.pro", now: NOW, ...(channelId ? { channelId } : {}) })) });

  it("Add to Slack adds a channel each time, up to 5; the 6th is refused and nothing is posted to it", async () => {
    let n = 0;
    const w = world(() => hook(++n));
    for (let i = 0; i < 5; i++) expect((await add(w)).result).toBe("connected");
    expect(w.channels.get(A)!.map((c) => c.channel)).toEqual(["c1", "c2", "c3", "c4", "c5"]);
    const posts = w.calls.filter((c) => c.url.startsWith("https://hooks.slack.com")).length;
    expect(await add(w)).toMatchObject({ result: "failed", message: "Up to 5 channels per feed." });
    expect(w.channels.get(A)).toHaveLength(5);
    expect(w.calls.filter((c) => c.url.startsWith("https://hooks.slack.com"))).toHaveLength(posts);
  });

  it("the same channel in the same workspace is kept once: Already connected", async () => {
    const w = world(() => hook(1));
    await add(w);
    expect(await add(w)).toMatchObject({ result: "failed", message: "Already connected" });
    expect(w.channels.get(A)).toHaveLength(1);
  });

  it("Change channel replaces only that row, on that feed only", async () => {
    let n = 0;
    const w = world(() => hook(++n));
    await add(w); await add(w); await add(w, B);
    const second = w.channels.get(A)![1]!.id;
    expect((await add(w, A, second)).result).toBe("connected");
    expect(w.channels.get(A)!.map((c) => c.channel)).toEqual(["c1", "c4"]);
    expect(w.channels.get(B)!.map((c) => c.channel)).toEqual(["c3"]);
    // A row id from feed A used on feed B changes nothing in A: it adds to B instead.
    await add(w, B, w.channels.get(A)![0]!.id);
    expect(w.channels.get(A)!.map((c) => c.channel)).toEqual(["c1", "c4"]);
    expect(w.channels.get(B)!.map((c) => c.channel)).toEqual(["c3", "c5"]);
  });

  it("a connect link adds a row to its own feed only, and a refused duplicate leaves the link usable", async () => {
    let n = 0;
    const w = world(() => hook(n));
    n = 1; await add(w);
    const link = (await makeLink(w.store, { topicId: A, userId: ADAM, host: "curatr.pro", now: NOW }))!;
    const token = link.url.split("/").pop()!;
    const go = async () => w.finish({ state: w.stateOf(await startFromLink(w.store, token, "curatr.pro", NOW)) });
    expect(await go()).toMatchObject({ result: "failed", message: "Already connected" });
    n = 2;
    expect((await go()).result).toBe("connected");
    expect(w.channels.get(A)!.map((c) => [c.channel, c.connected_via])).toEqual([["c1", "button"], ["c2", "link"]]);
    expect(w.channels.has(B)).toBe(false);
    expect(await startFromLink(w.store, token, "curatr.pro", NOW)).toBeNull();
  });
});
