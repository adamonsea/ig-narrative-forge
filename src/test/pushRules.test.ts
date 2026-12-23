import { describe, expect, it } from "vitest";
import {
  buildPayload, claimOutcome, cleanSubject, distinctDevices, leadHeadline, outcomeFor, ownsDevice,
  pickRoundup, pushText, retryWaitMs, roundupUrl, runBatch, shouldAlert, type RoundupRow,
} from "@/lib/pushRules";
import { parseDeviceRequest, parseProof } from "../../supabase/functions/save-push-subscription/validate";

const row = (o: Partial<RoundupRow>): RoundupRow => ({
  id: "r1", roundup_type: "daily", period_start: "2026-12-22T00:00:00+00:00", created_at: "2026-12-22T23:00:07Z",
  is_published: true, story_ids: ["a", "b"], ...o,
});
const at = (s: string) => Date.parse(s);
const dev = (n: number) => ({ ids: [`row${n}`], sub: { endpoint: `https://push.example/${n}`, keys: { p256dh: "p", auth: "a" } } });

describe("choosing the roundup", () => {
  it("sends nothing when there is none", () => {
    expect(pickRoundup([], "daily", at("2026-12-23T09:05:00Z"))).toBeNull();
  });
  it("sends nothing for an empty or unpublished one", () => {
    expect(pickRoundup([row({ story_ids: [] })], "daily", at("2026-12-23T09:05:00Z"))).toBeNull();
    expect(pickRoundup([row({ is_published: false })], "daily", at("2026-12-23T09:05:00Z"))).toBeNull();
  });
  it("sends nothing for an old one", () => {
    expect(pickRoundup([row({ created_at: "2026-12-21T23:00:00Z" })], "daily", at("2026-12-23T09:05:00Z"))).toBeNull();
  });
  it("the 09:05 run picks last night's roundup, made at 23:00", () => {
    const r = pickRoundup([row({ id: "old", created_at: "2026-12-21T23:00:00Z" }), row({ id: "new" })], "daily", at("2026-12-23T09:05:00Z"));
    expect(r?.id).toBe("new");
    expect(roundupUrl("https://curatr.pro", "eastbourne", "daily", r!.period_start)).toBe("https://curatr.pro/@eastbourne/daily/2026-12-22");
  });
  it("a Sunday run picks the week that starts on the Monday, not today minus 7", () => {
    const weekly = row({ id: "w", roundup_type: "weekly", period_start: "2026-12-14T00:00:00+00:00", created_at: "2026-12-20T06:00:28Z" });
    const r = pickRoundup([weekly, row({})], "weekly", at("2026-12-20T09:10:00Z"));
    expect(r?.id).toBe("w");
    expect(roundupUrl("https://curatr.pro/", "eastbourne", "weekly", r!.period_start)).toBe("https://curatr.pro/@eastbourne/weekly/2026-12-14");
  });
  it("a roundup created late, after the run, is not announced by that run", () => {
    expect(pickRoundup([row({ created_at: "2026-12-23T10:00:00Z" })], "daily", at("2026-12-23T09:05:00Z"))).toBeNull();
  });
});

describe("once only", () => {
  it("the second claim of the same roundup is refused", () => {
    expect(claimOutcome(null)).toBe("claimed");
    expect(claimOutcome("23505")).toBe("already");
    expect(claimOutcome("42501")).toBe("failed");
  });
});

describe("what it says", () => {
  it("one story: headline only", () => expect(pushText("Pier reopens", 1)).toBe("Pier reopens"));
  it("two stories", () => expect(pushText("Pier reopens", 2)).toBe("Pier reopens and 1 more story"));
  it("five stories", () => expect(pushText("Pier reopens", 5)).toBe("Pier reopens and 4 more stories"));
  it("is plain text of a sensible length", () => {
    const t = pushText(`<b>${"word ".repeat(60)}</b>`, 3);
    expect(t).not.toContain("<");
    expect(t.length).toBeLessThan(140);
    expect(t.endsWith("… and 2 more stories")).toBe(true);
  });
  it("takes the lead headline from the roundup and has no badge", () => {
    expect(leadHeadline([{ type: "hero", content: "Today" }, { type: "story_preview", content: "Lead" }, { type: "story_preview", content: "Second" }])).toBe("Lead");
    const p = buildPayload({ feedName: "Eastbourne Briefing", body: "x", url: "u", icon: "i", nowMs: 1 });
    expect(p.title).toBe("Eastbourne Briefing");
    expect("badge" in p).toBe(false);
  });
});

describe("each status code", () => {
  it("sorts answers", () => {
    expect([201, 404, 410, 401, 403, 429, 503, 400, 0].map(outcomeFor)).toEqual(["sent", "gone", "gone", "ours", "ours", "retry", "retry", "failed", "failed"]);
  });
  it("404 and 410 switch off only that device", async () => {
    const r = await runBatch([dev(1), dev(2), dev(3)], async (d) => ({ status: d.ids[0] === "row2" ? 410 : 201 }));
    expect(r).toMatchObject({ delivered: 2, gone: 1, failed: 0, goneIds: ["row2"], stopped: false });
  });
  it("401 and 403 are our fault: no reader row is touched and the batch stops", async () => {
    let calls = 0;
    const r = await runBatch(Array.from({ length: 12 }, (_, i) => dev(i)), async () => { calls++; return { status: 403 }; }, { parallel: 5 });
    expect(r.goneIds).toEqual([]);
    expect(r.stopped).toBe(true);
    expect(calls).toBe(5);
    expect(r).toMatchObject({ devices: 12, delivered: 0, failed: 12 });
    expect(shouldAlert(r)).toBe(true);
  });
  it("429 and 5xx get one retry, honouring Retry-After", async () => {
    const waits: number[] = []; let calls = 0;
    const r = await runBatch([dev(1)], async () => (++calls === 1 ? { status: 429, retryAfter: "2" } : { status: 201 }), { sleep: async (ms) => { waits.push(ms); } });
    expect(r.delivered).toBe(1); expect(calls).toBe(2); expect(waits).toEqual([2000]);
    calls = 0;
    const bad = await runBatch([dev(1)], async () => { calls++; return { status: 503 }; }, { sleep: async () => {} });
    expect(calls).toBe(2); expect(bad).toMatchObject({ delivered: 0, failed: 1, goneIds: [] });
    expect(retryWaitMs("600", 0)).toBe(5000);
  });
  it("one send per device, however many rows hold it", () => {
    const sub = { endpoint: "https://push.example/1", keys: { p256dh: "p", auth: "a" } };
    expect(distinctDevices([{ id: "1", push_subscription: sub }, { id: "2", push_subscription: sub }, { id: "3", push_subscription: null }])).toEqual([{ ids: ["1", "2"], sub }]);
  });
  it("alerts only for real trouble", () => {
    expect(shouldAlert({ devices: 0, delivered: 0, failed: 0 })).toBe(false);
    expect(shouldAlert({ devices: 4, delivered: 0, failed: 0 })).toBe(true);
    expect(shouldAlert({ devices: 4, delivered: 1, failed: 3 })).toBe(true);
    expect(shouldAlert({ devices: 4, delivered: 2, failed: 0 })).toBe(false);
  });
});

describe("a device and its own sign-up", () => {
  const stored = { endpoint: "https://push.example/abc", keys: { p256dh: "pppppppp", auth: "secret-auth" } };
  it("needs both the endpoint and the auth secret", () => {
    expect(ownsDevice(stored, { endpoint: stored.endpoint, auth: "secret-auth" })).toBe(true);
    expect(ownsDevice(stored, { endpoint: stored.endpoint, auth: "someone-else" })).toBe(false);
    expect(ownsDevice(stored, { endpoint: "https://push.example/other", auth: "secret-auth" })).toBe(false);
    expect(ownsDevice({ endpoint: stored.endpoint }, { endpoint: stored.endpoint, auth: "" })).toBe(false);
  });
  it("refuses a request without proof, or for a list", () => {
    const topicId = "11111111-1111-4111-8111-111111111111";
    expect(parseDeviceRequest({ action: "status", topicId })).toEqual({ error: "Invalid device" });
    expect(parseDeviceRequest({ action: "off", topicId, device: { endpoint: stored.endpoint } })).toEqual({ error: "Invalid device" });
    expect(parseDeviceRequest({ action: "list", topicId })).toEqual({ error: "Invalid action" });
    expect(parseProof({ endpoint: "http://push.example/abc", auth: "secret-auth" })).toBeNull();
    expect(parseDeviceRequest({ action: "off", topicId, device: { endpoint: stored.endpoint, auth: "secret-auth" } })).toMatchObject({ action: "off", notificationType: null });
  });
});

describe("the sender's address", () => {
  it("repairs a stray space and falls back when unusable", () => {
    expect(cleanSubject("mailto: hello@curatr.pro", "mailto:f@x.io")).toBe("mailto:hello@curatr.pro");
    expect(cleanSubject("hello", "mailto:f@x.io")).toBe("mailto:f@x.io");
  });
});
