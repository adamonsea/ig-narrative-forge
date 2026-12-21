import { describe, expect, it } from "vitest";
import { PAGE_MEMORY, cannotBeKept, choosePaidReads, stillRemembered } from "../../supabase/functions/_shared/paidReadGate.ts";

const now = Date.parse("2026-12-21T12:00:00Z");
const ago = (h: number) => new Date(now - h * 3_600_000).toISOString();
const feed = { feedUrl: "https://www.bylinesnetwork.org/sussex/feed/", negativeKeywords: ["horoscope"], keywords: ["Eastbourne", "pier"] };

describe("paid read gate", () => {
  it("never pays for another region's section of a network", () => {
    expect(cannotBeKept({ url: "https://www.bylinesnetwork.org/north-west/a-story/" }, feed)).toBe("other_section");
    expect(cannotBeKept({ url: "https://www.bylinesnetwork.org/sussex/a-story/" }, feed)).toBeNull();
  });
  it("leaves out a headline carrying one of the feed's excluded words, and nothing else", () => {
    expect(cannotBeKept({ url: "https://site.example/a", title: "Your weekly Horoscope" }, feed)).toBe("negative_keyword");
    expect(cannotBeKept({ url: "https://site.example/a", title: "Council meets on Tuesday" }, feed)).toBeNull();
    expect(cannotBeKept({ url: "https://site.example/a" }, feed)).toBeNull();
    // A trusted source's stories are kept whatever their words, so they are never left out on the headline
    expect(cannotBeKept({ url: "https://site.example/a", title: "Your weekly Horoscope" }, { ...feed, trusted: true })).toBeNull();
  });
  it("never pays twice: held and already-read pages are skipped", () => {
    const pages = ["a", "b", "c", "d"].map((x) => ({ url: `https://site.example/${x}` }));
    const memory = new Map([["https://site.example/b", { outcome: "dropped", read_at: ago(48) }], ["https://site.example/c", { outcome: "kept", read_at: ago(200) }]]);
    const r = choosePaidReads(pages, new Set(["https://site.example/a"]), memory, feed, now);
    expect(r.read.map((p) => p.url)).toEqual(["https://site.example/d"]);
    expect([r.held, r.remembered, r.ruledOut]).toEqual([1, 2, 0]);
  });
  it("tries an unreadable page once more after a day, then leaves it alone", () => {
    expect(stillRemembered({ outcome: "unreadable", tries: 1, read_at: ago(PAGE_MEMORY.retryHours - 1) }, now)).toBe(true);
    expect(stillRemembered({ outcome: "unreadable", tries: 1, read_at: ago(PAGE_MEMORY.retryHours + 1) }, now)).toBe(false);
    expect(stillRemembered({ outcome: "unreadable", tries: PAGE_MEMORY.maxTries, read_at: ago(PAGE_MEMORY.retryHours + 1) }, now)).toBe(true);
    expect(stillRemembered({ outcome: "dropped", read_at: ago(PAGE_MEMORY.days * 24 + 1) }, now)).toBe(false);
  });
  it("reads likely matches first and drops none of the rest", () => {
    const pages = [{ url: "https://site.example/budget-vote", title: "Budget vote" }, { url: "https://site.example/x", title: "Eastbourne pier reopens" }, { url: "https://site.example/eastbourne-fair" }];
    const r = choosePaidReads(pages, new Set(), new Map(), feed, now);
    expect(r.read.map((p) => p.url)).toEqual(["https://site.example/x", "https://site.example/eastbourne-fair", "https://site.example/budget-vote"]);
  });
});
