import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  arrivalText, feedFromPath, pickFeedRegistration, feedScope, rememberKey, syncOnVisit, turnOff, turnOn,
  type PushEnv, type PushKind, type Proof, type Remembered, type Sub,
} from "@/lib/feedPush";
import { pickRoundup, pushTrouble, weeklyBriefingUrl } from "@/lib/pushRules";

const SERVER_KEY = "server-key";
function fake(o: { sub?: Sub | null; remembered?: Remembered | null; saveOk?: boolean; permission?: NotificationPermission; serverKinds?: PushKind[] } = {}) {
  const log: string[] = [];
  const saves: { kind: PushKind; endpoint: string; previous?: Proof }[] = [];
  let sub = o.sub ?? null;
  let remembered = o.remembered ?? null;
  let n = 0;
  const env: PushEnv = {
    permission: async (ask) => { if (ask) log.push("asked"); return o.permission ?? "granted"; },
    key: async () => SERVER_KEY,
    getSub: async () => sub,
    subscribe: async (key) => { log.push("subscribe"); sub = { endpoint: `https://push.example/new${++n}`, auth: "new-auth", key, json: {} }; return sub; },
    unsubscribe: async () => { log.push("unsubscribe"); sub = null; },
    save: async (kind, s, previous) => { saves.push({ kind, endpoint: s.endpoint, ...(previous ? { previous } : {}) }); return o.saveOk ?? true; },
    status: async () => o.serverKinds ?? [],
    off: async (kind) => { log.push(`off:${kind}`); return true; },
    recall: () => remembered,
    remember: (r) => { remembered = r; },
  };
  return { env, log, saves, sub: () => sub, remembered: () => remembered };
}
const oldSub: Sub = { endpoint: "https://push.example/old", auth: "old-auth", key: "app-key", json: {} };
const goodSub: Sub = { endpoint: "https://push.example/good", auth: "good-auth", key: SERVER_KEY, json: {} };

describe("a visit", () => {
  it("renews a subscription made with a different key and saves it with previous", async () => {
    const f = fake({ sub: oldSub, serverKinds: ["daily", "weekly"] });
    expect(await syncOnVisit(f.env)).toBe("renewed");
    expect(f.log).toEqual(["unsubscribe", "subscribe"]);
    expect(f.saves.map((s) => s.kind)).toEqual(["daily", "weekly"]);
    expect(f.saves[0]?.previous).toEqual({ endpoint: oldSub.endpoint, auth: oldSub.auth });
    expect(f.sub()?.key).toBe(SERVER_KEY);
  });
  it("same key: does nothing at all, and never unsubscribes", async () => {
    const f = fake({ sub: goodSub, remembered: { endpoint: goodSub.endpoint, auth: goodSub.auth, types: ["daily"] } });
    expect(await syncOnVisit(f.env)).toBe("same");
    expect(f.log).toEqual([]);
    expect(f.saves).toEqual([]);
  });
  it("a different key with nothing switched on is left alone", async () => {
    const f = fake({ sub: oldSub, serverKinds: [] });
    expect(await syncOnVisit(f.env)).toBe("idle");
    expect(f.log).toEqual([]);
  });
  it("never asks for permission", async () => {
    const f = fake({ permission: "default", sub: oldSub, serverKinds: ["daily"] });
    expect(await syncOnVisit(f.env)).toBe("idle");
    expect(f.log).toEqual([]);
  });
  it("the browser changed its address: the new one is saved in place of the old", async () => {
    const f = fake({ sub: goodSub, remembered: { endpoint: "https://push.example/before", auth: "before-auth", types: ["weekly"] } });
    expect(await syncOnVisit(f.env)).toBe("renewed");
    expect(f.log).toEqual([]);
    expect(f.saves).toEqual([{ kind: "weekly", endpoint: goodSub.endpoint, previous: { endpoint: "https://push.example/before", auth: "before-auth" } }]);
  });
});

describe("the switches", () => {
  it("on only after the server confirms; asks for permission only then", async () => {
    const f = fake();
    expect(await turnOn(f.env, "daily")).toEqual({ ok: true });
    expect(f.log).toEqual(["asked", "subscribe"]);
    expect(f.remembered()?.types).toEqual(["daily"]);
  });
  it("a failed save is undone in the browser", async () => {
    const f = fake({ saveOk: false });
    expect(await turnOn(f.env, "daily")).toEqual({ ok: false, why: "save" });
    expect(f.log).toEqual(["asked", "subscribe", "unsubscribe"]);
    expect(f.sub()).toBeNull();
    expect(f.remembered()).toBeNull();
  });
  it("a failed save never removes a subscription the other switch relies on", async () => {
    const f = fake({ saveOk: false, sub: goodSub, remembered: { endpoint: goodSub.endpoint, auth: goodSub.auth, types: ["weekly"] } });
    expect(await turnOn(f.env, "daily")).toEqual({ ok: false, why: "save" });
    expect(f.log).toEqual(["asked"]);
    expect(f.sub()).toBe(goodSub);
  });
  it("blocked: nothing is subscribed", async () => {
    const f = fake({ permission: "denied" });
    expect(await turnOn(f.env, "weekly")).toEqual({ ok: false, why: "blocked" });
    expect(f.log).toEqual(["asked"]);
  });
  it("off works at once and keeps the other switch", async () => {
    const f = fake({ sub: goodSub, remembered: { endpoint: goodSub.endpoint, auth: goodSub.auth, types: ["daily", "weekly"] } });
    expect(await turnOff(f.env, "daily")).toBe(true);
    expect(f.log).toEqual(["off:daily"]);
    expect(f.remembered()?.types).toEqual(["weekly"]);
    expect(f.sub()).toBe(goodSub);
  });
});

describe("when it arrives, in the reader's time", () => {
  const winter = new Date("2026-12-23T12:00:00Z"), summer = new Date("2026-07-15T12:00:00Z");
  it("UK winter and summer time", () => {
    expect(arrivalText("daily", winter, "Europe/London")).toBe("About 9am");
    expect(arrivalText("daily", summer, "Europe/London")).toBe("About 10am");
    expect(arrivalText("weekly", winter, "Europe/London")).toBe("Sundays, about 9am");
    expect(arrivalText("weekly", summer, "Europe/London")).toBe("Sundays, about 10am");
  });
  it("other places", () => {
    expect(arrivalText("daily", winter, "Europe/Stockholm")).toBe("About 10am");
    expect(arrivalText("daily", winter, "America/New_York")).toBe("About 4am");
    expect(arrivalText("weekly", winter, "Pacific/Auckland")).toBe("Sundays, about 10pm");
    expect(arrivalText("weekly", winter, "Pacific/Kiritimati")).toBe("Sundays, about 11pm");
  });
});

describe("two feeds in one browser stay separate", () => {
  it("own scope, own memory, own address", () => {
    expect(feedScope("eastbourne")).toBe("/@eastbourne");
    expect(feedScope("lisbon")).not.toBe(feedScope("eastbourne"));
    expect(rememberKey("a")).not.toBe(rememberKey("b"));
    expect(feedFromPath("/@eastbourne/daily/2026-12-22")).toBe("eastbourne");
    expect(feedFromPath("/feed/eastbourne")).toBe("eastbourne");
    expect(feedFromPath("/dashboard")).toBeNull();
  });
});

describe("the worker's rules (public/sw.js)", () => {
  const self: Record<string, any> = { location: { origin: "https://curatr.pro" }, registration: { scope: "https://curatr.pro/@eastbourne" }, addEventListener: () => {} };
  new Function("self", readFileSync("public/sw.js", "utf8"))(self);
  const { pickClient, tagFor, typeOf, feedOf } = self["curatrPush"];
  const tabs = [
    { url: "https://curatr.pro/dashboard" }, { url: "https://curatr.pro/@lisbon" },
    { url: "https://curatr.pro/@eastbourne/story/1" }, { url: "https://curatr.pro/dashboard/topics/eastbourne" },
  ];
  it("a tap uses an open tab only in the same feed", () => {
    expect(pickClient(tabs, "https://curatr.pro/@eastbourne/daily/2026-12-22")).toBe(tabs[2]);
    expect(pickClient(tabs.slice(0, 2), "https://curatr.pro/@eastbourne/daily/2026-12-22")).toBeNull();
    expect(pickClient([tabs[0], tabs[3]], "https://curatr.pro/@eastbourne")).toBeNull();
    expect(pickClient([{ url: "https://curatr.pro/feed/eastbourne" }], "https://curatr.pro/@eastbourne")).not.toBeNull();
  });
  it("a newer daily replaces a daily, never a weekly, and never another feed's", () => {
    const daily = tagFor(feedOf("/@eastbourne"), typeOf("https://curatr.pro/@eastbourne/daily/2026-12-22"));
    expect(daily).toBe(tagFor("eastbourne", typeOf("/@eastbourne/daily/2026-12-23")));
    expect(daily).not.toBe(tagFor("eastbourne", typeOf("/@eastbourne/weekly/2026-12-14")));
    expect(daily).not.toBe(tagFor("lisbon", "daily"));
  });
});

describe("the alert", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const run = (o: Partial<{ devices: number; delivered: number; failed: number; claimed_at: string; finished_at: string | null }>) =>
    ({ devices: 4, delivered: 4, failed: 0, claimed_at: "2026-12-23T09:05:00Z", finished_at: "2026-12-23T09:05:05Z", ...o });
  it("emails for none delivered, mostly failed, or never finished; not for a good run or gone devices", () => {
    expect(pushTrouble([run({})], now)).toEqual({ failed: [], stuck: [] });
    expect(pushTrouble([run({ delivered: 2, failed: 0 })], now).failed).toHaveLength(0);
    expect(pushTrouble([run({ delivered: 0, failed: 4 })], now).failed).toHaveLength(1);
    expect(pushTrouble([run({ delivered: 1, failed: 3 })], now).failed).toHaveLength(1);
    expect(pushTrouble([run({ finished_at: null })], now).stuck).toHaveLength(1);
    expect(pushTrouble([run({ finished_at: null, claimed_at: "2026-12-23T11:30:00Z" })], now).stuck).toHaveLength(0);
  });
});

describe("a feed never picks up another feed's registration", () => {
  const brighton = { scope: "https://curatr.pro/@brighton" }, news = { scope: "https://curatr.pro/@brighton-news" };
  it("brighton and brighton-news stay apart", () => {
    expect(pickFeedRegistration([brighton], "brighton-news")).toBeNull();
    expect(pickFeedRegistration([brighton, news], "brighton-news")).toBe(news);
    expect(pickFeedRegistration([news, brighton], "brighton")).toBe(brighton);
    expect(pickFeedRegistration([{ scope: "https://curatr.pro/" }], "brighton")).toBeNull();
  });
});

describe("the weekly email's button", () => {
  const weekly = { id: "w", roundup_type: "weekly", period_start: "2026-12-14T00:00:00+00:00", created_at: "2026-12-20T06:00:28Z", is_published: true, story_ids: ["a"] };
  it("a Sunday send opens the week being sent, not the one before", () => {
    const r = pickRoundup([weekly], "weekly", Date.parse("2026-12-20T09:10:00Z"));
    expect(weeklyBriefingUrl("https://curatr.pro", "eastbourne", r)).toBe("https://curatr.pro/@eastbourne/weekly/2026-12-14");
  });
  it("no roundup found: the feed's page, never a guessed week", () => {
    const r = pickRoundup([weekly], "weekly", Date.parse("2026-12-23T09:10:00Z"));
    expect(r).toBeNull();
    expect(weeklyBriefingUrl("https://curatr.pro/", "eastbourne", r)).toBe("https://curatr.pro/@eastbourne");
  });
});
