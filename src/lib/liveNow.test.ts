// run with: bun test ./src/lib/liveNow.test.ts
import { describe, expect, it } from "bun:test";
import { findLiveRepeat, groupHeld, isRepeatOfLive, splitLiveNow, staleHeld, withJustPublished } from "./liveNow";

const NOW = Date.parse("2026-11-17T09:00:00Z");
const base = { is_published: true, topic_article_id: "ta", article_published_at: null };

describe("Live now mirrors the feed", () => {
  it("keeps only published (or published-flag ready) feed stories", () => {
    const { live, held } = splitLiveNow([
      { ...base, id: "a", status: "published", created_at: "2026-11-17T08:00:00Z" },
      { ...base, id: "b", status: "ready", created_at: "2026-11-17T07:00:00Z" },
      { ...base, id: "c", status: "draft", created_at: "2026-11-17T06:00:00Z", is_published: false },
      { ...base, id: "d", status: "ready", created_at: "2026-11-17T05:00:00Z", is_published: false },
      { ...base, id: "e", status: "published", created_at: "2026-11-17T04:00:00Z", topic_article_id: null },
      { ...base, id: "f", status: "archived", created_at: "2026-11-17T03:00:00Z", is_published: false },
    ], NOW);
    expect(live.map((s) => s.id)).toEqual(["a", "b"]);
    expect(held.map((s) => s.id)).toEqual(["c", "d", "e"]);
  });

  it("orders by display date (older originals slot back in), then id", () => {
    const { live } = splitLiveNow([
      { ...base, id: "old-original", status: "published", created_at: "2026-11-17T08:30:00Z", article_published_at: "2026-11-01T10:00:00Z" },
      { ...base, id: "b", status: "published", created_at: "2026-11-16T10:00:00Z" },
      { ...base, id: "c", status: "published", created_at: "2026-11-16T10:00:00Z" },
      { ...base, id: "new", status: "published", created_at: "2026-11-17T08:00:00Z" },
    ], NOW);
    expect(live.map((s) => s.id)).toEqual(["new", "c", "b", "old-original"]);
  });

  it("leaves out stories whose display date is still in the future", () => {
    const { live } = splitLiveNow([{ ...base, id: "x", status: "published", created_at: "2026-11-17T10:00:00Z" }], NOW);
    expect(live).toEqual([]);
  });
});

describe("stale written stories", () => {
  const held = (id: string, created_at: string, extra: Record<string, unknown> = {}) => ({ ...base, id, status: "draft", is_published: false, created_at, ...extra });
  it("a draft written 8 days ago is stale", () => {
    expect(staleHeld([held("a", "2026-11-09T08:00:00Z")], NOW).map((s) => s.id)).toEqual(["a"]);
  });
  it("a draft written 6 days ago is not stale", () => {
    expect(staleHeld([held("b", "2026-11-11T09:00:00Z")], NOW)).toEqual([]);
  });
  it("an old story scheduled for later is not stale", () => {
    expect(staleHeld([held("c", "2026-10-28T09:00:00Z", { status: "ready", scheduled_publish_at: "2026-11-18T09:00:00Z" })], NOW)).toEqual([]);
  });
});

describe("Story pool groups", () => {
  const s = (id: string, status: string, created_at: string, extra: Record<string, unknown> = {}) => ({ ...base, id, status, is_published: false, created_at, ...extra });
  it("a draft from 2 days ago needs the owner's OK", () => {
    expect(groupHeld([s("a", "draft", "2026-11-15T09:00:00Z")], NOW).toCheck.map((x) => x.id)).toEqual(["a"]);
  });
  it("a draft whose release time has passed still needs the owner's OK", () => {
    expect(groupHeld([s("b", "draft", "2026-11-16T09:00:00Z", { scheduled_publish_at: "2026-11-17T06:00:00Z" })], NOW).toCheck.map((x) => x.id)).toEqual(["b"]);
  });
  it("a ready story is queued, not waiting for an OK", () => {
    const g = groupHeld([s("c", "ready", "2026-11-17T08:00:00Z", { scheduled_publish_at: "2026-11-17T18:00:00Z" })], NOW);
    expect(g.queued.map((x) => x.id)).toEqual(["c"]);
    expect(g.toCheck).toEqual([]);
  });
  it("a draft over a week old is not asked about", () => {
    const g = groupHeld([s("d", "draft", "2026-11-09T08:00:00Z")], NOW);
    expect(g.toCheck).toEqual([]);
    expect(g.other.map((x) => x.id)).toEqual(["d"]);
  });
});

describe("repeats of live stories", () => {
  const live = ["Eastbourne primary pupils get hands-on introduction to careers in construction"];
  it("the same headline counts as a repeat", () => {
    expect(isRepeatOfLive("Eastbourne primary pupils get hands-on introduction to careers in construction", live)).toBe(true);
  });
  it("a different story about pupils is not a repeat", () => {
    expect(isRepeatOfLive("Pupils in Eastbourne school turn £10 into £4,000 for foodbank", live)).toBe(false);
  });
});

describe("Publishing from the Desk", () => {
  it("moves a just-published draft into Live now before the next load", () => {
    const stories = [
      { ...base, id: "live", status: "published", created_at: "2026-11-17T08:00:00Z" },
      { ...base, id: "ok", status: "draft", is_published: false, created_at: "2026-11-17T07:00:00Z" },
      { ...base, id: "queued", status: "ready", is_published: false, scheduled_publish_at: "2026-11-17T18:00:00Z", created_at: "2026-11-17T06:00:00Z" },
    ];
    const { live, held } = splitLiveNow(withJustPublished(stories, new Set(["ok", "queued"])), NOW);
    expect(live.map((s) => s.id)).toEqual(["live", "ok", "queued"]);
    expect(held).toEqual([]);
  });

  it("leaves everything else as it was", () => {
    const stories = [{ ...base, id: "ok", status: "draft", is_published: false, created_at: "2026-11-17T07:00:00Z" }];
    expect(withJustPublished(stories, new Set())).toBe(stories);
    expect(splitLiveNow(withJustPublished(stories, new Set(["other"])), NOW).live).toEqual([]);
  });
});

describe("findLiveRepeat", () => {
  const live = [
    { id: "a", title: "Christmas Day concert returns to Eastbourne bandstand" },
    { id: "b", title: "Council approves new cycle lane on seafront" },
  ];
  it("returns the live story a waiting headline repeats", () => {
    expect(findLiveRepeat("Christmas Day concert returns to the Eastbourne bandstand", live)?.id).toBe("a");
  });
  it("returns null when nothing live is close enough", () => {
    expect(findLiveRepeat("Pier reopens after storm repairs", live)).toBeNull();
  });
});


describe("queue release order", () => {
  it("lists the story due out first at the top, unscheduled last", () => {
    const now = Date.parse("2026-11-30T17:00:00Z");
    const mk = (id: string, at: string | null) => ({ id, status: "ready", created_at: "2026-11-30T10:00:00Z", scheduled_publish_at: at }) as any;
    const { queued } = groupHeld([mk("c", null), mk("b", "2026-12-01T06:00:00+00:00"), mk("a", "2026-11-30T18:00:00.000Z")], now);
    expect(queued.map((s: any) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("puts the oldest unscheduled story at the top of the unscheduled run", () => {
    const now = Date.parse("2026-11-30T17:00:00Z");
    const mk = (id: string, created_at: string) => ({ id, status: "ready", created_at, scheduled_publish_at: null }) as any;
    const { queued } = groupHeld([mk("new", "2026-11-30T12:00:00Z"), mk("old", "2026-11-29T09:00:00Z"), mk("mid", "2026-11-30T08:00:00Z")], now);
    expect(queued.map((s: any) => s.id)).toEqual(["old", "mid", "new"]);
  });

  it("keeps scheduled stories ahead of unscheduled ones, oldest first within each run", () => {
    const now = Date.parse("2026-11-30T17:00:00Z");
    const mk = (id: string, created_at: string, at: string | null) => ({ id, status: "ready", created_at, scheduled_publish_at: at }) as any;
    const { queued } = groupHeld([
      mk("late-unscheduled", "2026-11-28T09:00:00Z", null),
      mk("early-unscheduled", "2026-11-27T09:00:00Z", null),
      mk("late-slot", "2026-11-30T10:00:00Z", "2026-12-01T06:00:00Z"),
      mk("early-slot", "2026-11-30T11:00:00Z", "2026-11-30T18:00:00Z"),
    ], now);
    expect(queued.map((s: any) => s.id)).toEqual(["early-slot", "late-slot", "early-unscheduled", "late-unscheduled"]);
  });
});
