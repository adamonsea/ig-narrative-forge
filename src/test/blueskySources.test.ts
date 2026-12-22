import { describe, expect, it } from "vitest";
import {
  BLUESKY, accountAllowed, accountCandidates, accountOf, accountSuggestionFor, isBlueskyLink, listedPosts, parseBlueskyInput, postAllowed,
  postLink, postRate, postStates, postUrl, postVerdict, searchedAccounts, shownAccounts, type AccountSuggestion,
} from "@/lib/blueskySources";
import { SOCIAL, pickNewShorts, suggestionsFresh } from "@/lib/socialSources";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const DID = "did:plc:gd5o4pafbf7ziyvefimhedrm";
const author = (labels: unknown[] = []) => ({ did: DID, handle: "reporter.example", displayName: "Town Reporter", avatar: "https://cdn.bsky.app/a.jpg", labels });
const post = (n: number, o: { h?: number; record?: Record<string, unknown>; labels?: unknown[]; extra?: Record<string, unknown>; who?: unknown } = {}) => ({
  post: { uri: `at://${DID}/app.bsky.feed.post/p${n}`, author: o.who ?? author(), labels: o.labels ?? [], indexedAt: hoursAgo(o.h ?? 1),
    record: { $type: "app.bsky.feed.post", text: `Post ${n}`, createdAt: hoursAgo(o.h ?? 1), ...(o.record ?? {}) } },
  ...(o.extra ?? {}),
});

describe("Bluesky account input", () => {
  it("accepts a handle, a custom domain, a DID and a profile link", () => {
    expect(parseBlueskyInput("@name.bsky.social")).toEqual({ handle: "name.bsky.social" });
    expect(parseBlueskyInput("News.Example.co.uk")).toEqual({ handle: "news.example.co.uk" });
    expect(parseBlueskyInput(DID)).toEqual({ did: DID });
    expect(parseBlueskyInput("https://bsky.app/profile/name.bsky.social/post/abc")).toEqual({ handle: "name.bsky.social" });
    expect(parseBlueskyInput(`bsky.app/profile/${DID}`)).toEqual({ did: DID });
  });
  it("refuses other links and plain words", () => {
    expect(parseBlueskyInput("https://example.com/news")).toBeNull();
    expect(parseBlueskyInput("https://bsky.app/")).toBeNull();
    expect(parseBlueskyInput("eastbourne")).toBeNull();
    expect(isBlueskyLink("https://bsky.app/profile/x.bsky.social")).toBe(true);
    expect(isBlueskyLink("https://example.com")).toBe(false);
  });
});

describe("what comes in", () => {
  it("keeps original posts only: no replies, reposts, quote posts or posts with no words", () => {
    const body = { feed: [
      post(1),
      post(2, { record: { reply: { parent: {}, root: {} } } }),
      post(3, { extra: { reason: { $type: "app.bsky.feed.defs#reasonRepost" } } }),
      post(4, { record: { embed: { $type: "app.bsky.embed.record" } } }),
      post(5, { record: { embed: { $type: "app.bsky.embed.recordWithMedia" } } }),
      post(6, { record: { text: "  " } }),
      post(7, { who: { ...author(), did: "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa" } }),
      post(8, { extra: { reply: { parent: {} } } }),
    ] };
    expect(listedPosts(body, DID).map((p) => p.text)).toEqual(["Post 1"]);
  });
  it("keeps the words exactly as posted and takes one link: the link card first, else the first link in the text", () => {
    const text = "Line one\n\n  Line two — as written";
    expect(listedPosts({ feed: [post(1, { record: { text } })] }, DID)[0]?.text).toBe(text);
    const facet = { facets: [{ features: [{ $type: "app.bsky.richtext.facet#mention", did: "x" }] }, { features: [{ $type: "app.bsky.richtext.facet#link", uri: "https://example.com/a" }] }, { features: [{ $type: "app.bsky.richtext.facet#link", uri: "https://example.com/b" }] }] };
    expect(postLink(facet)).toBe("https://example.com/a");
    expect(postLink({ ...facet, embed: { $type: "app.bsky.embed.external", external: { uri: "https://example.com/card" } } })).toBe("https://example.com/card");
    expect(postLink({ facets: [{ features: [{ $type: "app.bsky.richtext.facet#link", uri: "javascript:alert(1)" }] }] })).toBeNull();
    expect(postLink({})).toBeNull();
  });
  it("skips posts labelled adult, sexual, graphic or similar, by moderators or by the author", () => {
    const [clean, porn, self, cancelled] = listedPosts({ feed: [
      post(1), post(2, { labels: [{ val: "porn" }] }), post(3, { record: { labels: { values: [{ val: "graphic-media" }] } } }), post(4, { labels: [{ val: "sexual", neg: true }] }),
    ] }, DID);
    expect([clean, porn, self, cancelled].map((p) => postAllowed(p!))).toEqual([true, false, false, true]);
  });
  it("leaves out accounts that ask not to be shown to logged-out viewers", () => {
    const hidden = accountOf(author([{ val: "!no-unauthenticated" }]))!;
    expect(accountAllowed(hidden)).toBe(false);
    expect(accountAllowed(accountOf(author())!)).toBe(true);
    const [p] = listedPosts({ feed: [post(1, { who: author([{ val: "!no-unauthenticated" }]) })] }, DID);
    expect(postAllowed(p!)).toBe(false);
    expect(searchedAccounts({ actors: [author([{ val: "!no-unauthenticated" }]), { ...author(), did: "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb" }] })).toHaveLength(1);
  });
  it("takes at most 5 per gather and nothing older than 72 hours at first sight", () => {
    const listed = listedPosts({ feed: [...[1, 2, 3, 4, 5, 6, 7].map((n) => post(n, { h: n })), post(8, { h: 73 })] }, DID).map((p) => ({ ...p, id: p.uri }));
    const picks = pickNewShorts(listed, new Set([listed[0]!.id]), NOW);
    expect(picks).toHaveLength(SOCIAL.maxPerRead);
    expect(picks.map((p) => p.text)).toEqual(["Post 2", "Post 3", "Post 4", "Post 5", "Post 6"]);
    expect(pickNewShorts(listed.filter((p) => p.text === "Post 8"), new Set(), NOW)).toEqual([]);
  });
  it("links to the post on Bluesky by the account's permanent DID", () => {
    expect(postUrl(DID, `at://${DID}/app.bsky.feed.post/3abc`)).toBe(`https://bsky.app/profile/${DID}/post/3abc`);
  });
});

describe("deletion check", () => {
  const uri = `at://${DID}/app.bsky.feed.post/p1`;
  it("removes a post that is gone or now labelled, and keeps one still there", () => {
    expect(postVerdict(postStates({ posts: [] }), uri)).toBe("remove");
    expect(postVerdict(postStates({ posts: [post(1).post] }), uri)).toBe("keep");
    expect(postVerdict(postStates({ posts: [post(1, { labels: [{ val: "!hide" }] }).post] }), uri)).toBe("remove");
    expect(postVerdict(postStates({ posts: [post(1, { who: author([{ val: "!no-unauthenticated" }]) }).post] }), uri)).toBe("remove");
  });
  it("removes nothing when the check fails or the answer can't be read", () => {
    expect(postVerdict(null, uri)).toBe("retry");
    expect(postVerdict(postStates(null), uri)).toBe("retry");
    expect(postVerdict(postStates({ error: "InternalServerError" }), uri)).toBe("retry");
  });
});

describe("account suggestions", () => {
  const feed = { name: "Eastbourne Briefing", region: "Eastbourne", keywords: ["eastbourne events"] };
  const acc = accountOf({ ...author(), description: "News for Eastbourne" })!;
  const posts = (hours: number[]) => listedPosts({ feed: hours.map((h, i) => post(i + 1, { h })) }, DID);
  it("suggests only accounts with at least two original posts in the last 30 days", () => {
    expect(accountSuggestionFor(acc, posts([5]), feed, NOW)).toBeNull();
    expect(accountSuggestionFor(acc, posts([5, 24 * 40]), feed, NOW)).toBeNull();
    const s = accountSuggestionFor(acc, posts([5, 30, 24 * 20]), feed, NOW);
    expect(s).toMatchObject({ did: DID, posts: 3, matches: ["Eastbourne"], sample: "Post 1" });
  });
  it("needs something the feed is about, and on a place feed the place itself", () => {
    expect(accountSuggestionFor(accountOf({ ...author(), description: "Cats" })!, posts([1, 2]), feed, NOW)).toBeNull();
    expect(accountSuggestionFor(accountOf({ ...author(), description: "World events and news" })!, posts([1, 2]), feed, NOW)).toBeNull();
    const national = accountOf({ ...author(), did: "did:plc:cccccccccccccccccccccccc", description: "World news" })!;
    expect(accountCandidates([national, acc], [], { maxCandidates: 1 }, "Eastbourne")).toEqual([acc]);
  });
  it("never shows followed or dismissed accounts, shows five at most, and reuses the list for 7 days", () => {
    const list: AccountSuggestion[] = Array.from({ length: 8 }, (_, i) => ({ did: `d${i}`, handle: `h${i}`, name: `N${i}`, avatar: null, sample: "", posts: 2, matches: ["Eastbourne"] }));
    expect(shownAccounts(list, ["d0"], ["d1"]).map((s) => s.did)).toEqual(["d2", "d3", "d4", "d5", "d6"]);
    expect(accountCandidates([acc, acc], [])).toHaveLength(1);
    expect(accountCandidates([acc], [DID])).toHaveLength(0);
    expect(suggestionsFresh(new Date(NOW - 6 * 86_400_000).toISOString(), NOW, BLUESKY.suggest)).toBe(true);
    expect(suggestionsFresh(new Date(NOW - 8 * 86_400_000).toISOString(), NOW, BLUESKY.suggest)).toBe(false);
    expect(postRate(13)).toBe("about 3 posts a week");
    expect(postRate(2)).toBe("about 2 posts a month");
  });
});
