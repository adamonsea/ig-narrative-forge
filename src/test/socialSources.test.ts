import { describe, expect, it } from "vitest";
import {
  SOCIAL, YOUTUBE_QUOTA, availability, channelIdFromHtml, embedUrl, itemTags, linkedArticleUrl, listedShorts, parseChannelInput, pastFeedLife,
  pickNewShorts, quotaAlert, quotaDayStart, quotaEstimate, quotaLine, recheckDue, shortsPlaylistId, socialStatus, videoStates,
} from "@/lib/socialSources";
import {
  SUGGEST, matchReasons, postingRate, rankSuggestions, searchedChannels, shownSuggestions, suggestCandidates, suggestLocale, suggestMaxUnits,
  suggestQueries, suggestionFor, suggestionsFresh, type ChannelSuggestion,
} from "@/lib/socialSources";
import { getCardPositions, shortPositions, shortSlot, whatsOnPositions, FEED_CARD_POSITIONS } from "@/lib/feedCardPositions";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const ID = "UC16niRr50-MSBwiO3YDb3RA";

describe("channel input", () => {
  it("accepts a channel ID, an @handle and channel links", () => {
    expect(parseChannelInput(ID)).toEqual({ channelId: ID });
    expect(parseChannelInput("@BBCNews")).toEqual({ handle: "@BBCNews" });
    expect(parseChannelInput("https://www.youtube.com/@BBCNews/shorts")).toEqual({ handle: "@BBCNews" });
    expect(parseChannelInput(`youtube.com/channel/${ID}`)).toEqual({ channelId: ID });
    expect(parseChannelInput("https://m.youtube.com/user/bbcnews")).toEqual({ username: "bbcnews" });
  });
  it("refuses video links and other sites", () => {
    expect(parseChannelInput("https://www.youtube.com/watch?v=abc")).toBeNull();
    expect(parseChannelInput("https://youtu.be/abc")).toBeNull();
    expect(parseChannelInput("https://example.com/@BBCNews")).toBeNull();
    expect(parseChannelInput("")).toBeNull();
  });
  it("reads the channel ID a channel page states and builds the Shorts-only list", () => {
    expect(channelIdFromHtml(`<link rel="canonical" href="https://www.youtube.com/channel/${ID}">`)).toBe(ID);
    expect(shortsPlaylistId(ID)).toBe("UUSH16niRr50-MSBwiO3YDb3RA");
  });
  it("plays on YouTube's privacy-enhanced address", () => {
    expect(embedUrl("abc123")).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/abc123\?/);
  });
});

describe("which Shorts are added", () => {
  const listed = [1, 5, 10, 20, 30, 71, 73, 200].map((h) => ({ id: `v${h}`, publishedAt: hoursAgo(h) }));
  it("takes at most 5 new Shorts a read, newest first", () => {
    expect(pickNewShorts(listed, new Set(), NOW).map((s) => s.id)).toEqual(["v1", "v5", "v10", "v20", "v30"]);
  });
  it("adds a 71-hour-old Short but not a 73-hour-old one", () => {
    const known = new Set(["v1", "v5", "v10", "v20", "v30"]);
    expect(pickNewShorts(listed, known, NOW).map((s) => s.id)).toEqual(["v71"]);
  });
  it("never adds one it already holds", () => {
    expect(pickNewShorts([{ id: "a", publishedAt: hoursAgo(1) }, { id: "a", publishedAt: hoursAgo(1) }], new Set(), NOW)).toHaveLength(1);
    expect(pickNewShorts([{ id: "a", publishedAt: hoursAgo(1) }], new Set(["a"]), NOW)).toHaveLength(0);
  });
  it("reads the API's list and video answers", () => {
    const list = listedShorts({ items: [{ snippet: { title: " Pier at dawn ", videoOwnerChannelTitle: "Town News", thumbnails: { high: { url: "h.jpg" }, maxres: { url: "m.jpg" } } }, contentDetails: { videoId: "v1", videoPublishedAt: hoursAgo(2) } }, { snippet: {} }] });
    expect(list).toEqual([{ id: "v1", publishedAt: hoursAgo(2), title: "Pier at dawn", thumbnail: "m.jpg", channelTitle: "Town News" }]);
    const states = videoStates({ items: [
      { id: "v1", snippet: { title: "Pier", tags: ["#Eastbourne", "Pier", "pier", "Sea", "extra"], description: "More: https://youtu.be/x and https://example.org/news/pier." }, status: { privacyStatus: "public", embeddable: true } },
      { id: "v2", snippet: {}, status: { privacyStatus: "private" } },
      { id: "v3", snippet: {}, status: { privacyStatus: "public", embeddable: false } },
    ] });
    expect(states.get("v1")).toMatchObject({ ok: true, tags: ["eastbourne", "pier", "sea"], linkedUrl: "https://example.org/news/pier" });
    expect(states.get("v2")?.ok).toBe(false);
    expect(states.get("v3")?.ok).toBe(false);
    expect(itemTags(null)).toEqual([]);
    expect(linkedArticleUrl("https://www.instagram.com/town")).toBeNull();
  });
});

describe("expiry", () => {
  it("leaves the feed after 7 days", () => {
    expect(pastFeedLife(hoursAgo(7 * 24 - 1), NOW)).toBe(false);
    expect(pastFeedLife(hoursAgo(7 * 24 + 1), NOW)).toBe(true);
  });
  it("removes a video that has gone, keeps one that is still up, and removes nothing when the check fails", () => {
    const up = videoStates({ items: [{ id: "v1", status: { privacyStatus: "public" } }] }).get("v1");
    expect(availability(true, up)).toBe("keep");
    expect(availability(true, undefined)).toBe("expire");
    expect(availability(true, { ...up!, ok: false })).toBe("expire");
    expect(availability(false, undefined)).toBe("retry");
    expect(availability(false, up)).toBe("retry");
  });
  it("checks availability daily and keeps nothing past 30 days", () => {
    expect(recheckDue(hoursAgo(19), NOW)).toBe(false);
    expect(recheckDue(hoursAgo(21), NOW)).toBe(true);
    expect(SOCIAL.purgeDays).toBeLessThan(30);
  });
});

describe("YouTube allowance", () => {
  it("estimates daily use for 10, 100 and 1,000 channels", () => {
    expect(quotaEstimate(10)).toEqual({ units: 40, share: 0.004 });
    expect(quotaEstimate(100)).toEqual({ units: 400, share: 0.04 });
    expect(quotaEstimate(1000)).toEqual({ units: 4000, share: 0.4 });
  });
  it("warns from 80% of the free allowance and not before", () => {
    expect(quotaAlert(7999)).toBeNull();
    expect(quotaAlert(8000)?.title).toContain("80%");
    expect(quotaAlert(9600)?.urgent).toBe(true);
    expect(quotaLine(12, 12)).toBe("YouTube API: 12 calls, 12 of 10,000 free units (0.1%). No charge.");
    expect(YOUTUBE_QUOTA.stopShare).toBeGreaterThan(YOUTUBE_QUOTA.warnShare);
  });
  it("starts the quota day at midnight Pacific Time", () => {
    expect(new Date(quotaDayStart(NOW)).toISOString()).toBe("2026-12-21T08:00:00.000Z");
    expect(new Date(quotaDayStart(Date.parse("2026-12-21T07:59:00Z"))).toISOString()).toBe("2026-12-20T08:00:00.000Z");
  });
});

describe("channel status", () => {
  const base = { last_checked_at: hoursAgo(1), failed_reads: 0, quiet_reads: 0, last_new_at: null };
  it("shows nothing when fine, and only the most pressing status otherwise", () => {
    expect(socialStatus(base, NOW)).toBeNull();
    expect(socialStatus({ ...base, last_checked_at: null }, NOW)?.key).toBe("checking");
    expect(socialStatus({ ...base, failed_reads: 3 }, NOW)?.key).toBe("cant_read");
    expect(socialStatus({ ...base, failed_reads: 2 }, NOW)).toBeNull();
    expect(socialStatus({ ...base, quiet_reads: 9 }, NOW)?.key).toBe("quiet");
  });
});

describe("where Shorts sit in the feed", () => {
  it("starts after story 2, stays 6 apart and never shares a position with another card", () => {
    const positions = shortPositions(60);
    expect(positions[0]).toBe(2);
    positions.slice(1).forEach((p, i) => expect(p - positions[i]!).toBeGreaterThanOrEqual(6));
    const taken = new Set<number>(whatsOnPositions(70));
    for (const type of Object.keys(FEED_CARD_POSITIONS) as (keyof typeof FEED_CARD_POSITIONS)[]) getCardPositions(type, 70).forEach((p) => taken.add(p));
    positions.forEach((p) => expect(taken.has(p)).toBe(false));
    expect(shortSlot(2)).toBe(0);
    expect(shortSlot(3)).toBe(-1);
    expect(shortSlot(positions[1]!)).toBe(1);
  });
});

describe("channel suggestions", () => {
  const feed = { name: "Eastbourne Briefing", region: "Eastbourne", keywords: ["eastbourne", "polegate", "eastbourne news", "crime", "eastbourne events"], landmarks: ["Eastbourne Pier"], currency: "GBP", languages: ["en-GB"] };
  const ch = (n: number) => `UC${String(n).padStart(22, "0")}`;
  const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
  const short = (d: number, title = "A Short") => ({ id: `s${d}`, publishedAt: daysAgo(d), title, thumbnail: `https://i.ytimg.com/${d}.jpg`, channelTitle: null });
  const sug = (n: number, shorts = 4, matches = ["Eastbourne"]): ChannelSuggestion => ({ channelId: ch(n), name: `Channel ${n}`, cover: null, coverTitle: "", shorts, matches });

  it("builds at most 3 searches from the feed's own place and subjects, with its country and language", () => {
    expect(suggestQueries(feed)).toEqual(["Eastbourne", "Eastbourne news", "Eastbourne events"]);
    expect(suggestQueries({ name: "The Climbing Briefing", keywords: ["bouldering", "trad", "sport climbing", "alpine"] })).toEqual(["Climbing", "Climbing sport", "Climbing bouldering"]);
    expect(suggestQueries({ name: "" })).toEqual([]);
    expect(suggestLocale(feed)).toEqual({ regionCode: "GB", relevanceLanguage: "en" });
    expect(suggestLocale({ name: "x", currency: "EUR" })).toEqual({});
    expect(suggestMaxUnits()).toBe(315);
  });
  it("keeps only channels with at least 2 Shorts in the last 60 days", () => {
    const c = { channelId: ch(1), name: "Eastbourne Life", description: "" };
    expect(suggestionFor(c, [short(3), short(59)], feed, NOW)?.shorts).toBe(2);
    expect(suggestionFor(c, [short(3), short(61)], feed, NOW)).toBeNull();
    expect(suggestionFor(c, [], feed, NOW)).toBeNull();
    expect(suggestionFor(c, [short(40), short(2, "Newest")], feed, NOW)).toMatchObject({ cover: "https://i.ytimg.com/2.jpg", coverTitle: "Newest" });
  });
  it("gives a short reason from the feed's own terms, and drops a channel that matches none", () => {
    expect(matchReasons("Eastbourne Life: local events and news", feed)).toEqual(["Eastbourne", "news", "events"]);
    expect(suggestionFor({ channelId: ch(2), name: "Eastbourne Events", description: "" }, [short(1), short(2)], feed, NOW)?.matches).toEqual(["Eastbourne", "events"]);
    expect(suggestionFor({ channelId: ch(3), name: "Cooking with Sam", description: "Recipes" }, [short(1), short(2)], feed, NOW)).toBeNull();
  });
  it("never checks or shows a channel already followed or dismissed, and shows at most 5", () => {
    const found = searchedChannels({ items: [1, 2, 2, 3, 4].map((n) => ({ id: { channelId: ch(n) }, snippet: { title: `Channel ${n}`, description: "" } })) });
    expect(suggestCandidates(found, [ch(1), ch(4)]).map((c) => c.channelId)).toEqual([ch(2), ch(3)]);
    expect(suggestCandidates(Array.from({ length: 40 }, (_, n) => ({ channelId: ch(n), name: "", description: "" })), [])).toHaveLength(SUGGEST.maxCandidates);
    const list = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => sug(n));
    expect(shownSuggestions(list, [ch(1)], [ch(3)]).map((s) => s.channelId)).toEqual([ch(2), ch(4), ch(5), ch(6), ch(7)]);
  });
  it("puts the closest and most active channels first", () => {
    expect(rankSuggestions([sug(1, 9), sug(2, 3, ["Eastbourne", "events"]), sug(3, 20)]).map((s) => s.channelId)).toEqual([ch(2), ch(3), ch(1)]);
  });
  it("reuses a feed's list for 7 days, then asks again", () => {
    expect(suggestionsFresh(daysAgo(6.9), NOW)).toBe(true);
    expect(suggestionsFresh(daysAgo(7.1), NOW)).toBe(false);
    expect(suggestionsFresh(null, NOW)).toBe(false);
  });
  it("says how often a channel posts", () => {
    expect(postingRate(26)).toBe("about 3 Shorts a week");
    expect(postingRate(9)).toBe("about 1 Short a week");
    expect(postingRate(4)).toBe("about 2 Shorts a month");
    expect(postingRate(2)).toBe("about 1 Short a month");
  });
});
