import { describe, expect, it } from "vitest";
import { LINKS, daysLeftChoice, embedShape, embedSrc, fbPostScale, fbPostWidth, instagramVerdict, linkPlatform, linkShowing, mixSocial, nextHop, parseSocialLink, shareHop, showUntil, type FeedLink } from "@/lib/socialLinks";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-23T09:00:00Z");
const ok = (input: string) => { const p = parseSocialLink(input); if (p?.state !== "ok") throw new Error(`not ok: ${input}`); return p; };

describe("link recognition", () => {
  it("knows Facebook reels, videos, watch links and posts", () => {
    expect(ok("https://www.facebook.com/reel/1708261330373296/?rdid=x&share_url=y")).toMatchObject({ platform: "facebook", kind: "reel", externalId: "1708261330373296", url: "https://www.facebook.com/reel/1708261330373296/" });
    expect(ok("https://m.facebook.com/wealden/videos/lets-not-let-fear/825571620014724/")).toMatchObject({ kind: "video", externalId: "825571620014724", url: "https://www.facebook.com/wealden/videos/825571620014724/", postedBy: "wealden" });
    expect(ok("facebook.com/watch/?v=825571620014724")).toMatchObject({ kind: "video", url: "https://www.facebook.com/watch/?v=825571620014724" });
    expect(ok("https://www.facebook.com/spokanecitycouncil/posts/click-the-link/1039519218307154/")).toMatchObject({ kind: "post", externalId: "1039519218307154", url: "https://www.facebook.com/spokanecitycouncil/posts/1039519218307154" });
    expect(ok("https://www.facebook.com/permalink.php?story_fbid=10154009990506729&id=20531316728")).toMatchObject({ kind: "post", externalId: "20531316728_10154009990506729" });
  });
  it("treats share links as needing the full address", () => {
    expect(parseSocialLink("https://www.facebook.com/share/v/1C6Ut1hsyw/")).toEqual({ state: "share", platform: "facebook", url: "https://www.facebook.com/share/v/1C6Ut1hsyw/" });
    expect(parseSocialLink("https://fb.watch/abc123/")).toMatchObject({ state: "share", platform: "facebook" });
    expect(parseSocialLink("https://www.instagram.com/share/reel/BAGzzzz")).toMatchObject({ state: "share", platform: "instagram" });
  });
  it("knows Instagram posts and reels, with or without the account in the address", () => {
    expect(ok("https://www.instagram.com/p/CUbHfhpswxt/?utm_source=ig_web")).toMatchObject({ platform: "instagram", kind: "post", url: "https://www.instagram.com/p/CUbHfhpswxt/", postedBy: null });
    expect(ok("https://www.instagram.com/redbridgecouncil/reel/DIylZNIgTtO/")).toMatchObject({ kind: "reel", url: "https://www.instagram.com/reel/DIylZNIgTtO/", postedBy: "@redbridgecouncil" });
    expect(ok("https://instagram.com/reels/DIylZNIgTtO")).toMatchObject({ kind: "reel", externalId: "DIylZNIgTtO" });
  });
  it("knows YouTube watch, youtu.be and Shorts links", () => {
    expect(ok("https://www.youtube.com/watch?v=jNQXAC9IVRw&t=4s")).toMatchObject({ platform: "youtube", kind: "video", externalId: "jNQXAC9IVRw", url: "https://www.youtube.com/watch?v=jNQXAC9IVRw" });
    expect(ok("https://youtu.be/jNQXAC9IVRw?si=abc")).toMatchObject({ kind: "video", externalId: "jNQXAC9IVRw" });
    expect(ok("https://m.youtube.com/shorts/jNQXAC9IVRw")).toMatchObject({ kind: "reel", url: "https://www.youtube.com/shorts/jNQXAC9IVRw" });
  });
  it("leaves news articles and look-alike hosts to the article reader", () => {
    for (const u of ["https://www.example.com/news/story", "https://facebook.com.example.com/reel/1708261330373296/", "https://notfacebook.com/reel/1708261330373296/",
      "https://www.facebook.com@evil.example/reel/1708261330373296/", "https://youtube.com.evil.example/watch?v=jNQXAC9IVRw", "https://instagram.com.evil.example/p/CUbHfhpswxt/", "ftp://facebook.com/reel/1708261330373296/", "not a link"]) {
      expect(parseSocialLink(u), u).toBeNull();
      expect(linkPlatform(u), u).toBeNull();
    }
  });
  it("refuses pages that aren't one post", () => {
    for (const u of ["https://www.facebook.com/wealden", "https://www.facebook.com/groups/123456/posts/987654321/", "https://www.instagram.com/redbridgecouncil/", "https://www.youtube.com/@jawed", "https://www.youtube.com/playlist?list=PL123", "https://www.facebook.com:8443/reel/1708261330373296/"]) {
      const p = parseSocialLink(u);
      expect(p === null || p.state === "unsupported", u).toBe(true);
    }
  });
});

describe("the player address", () => {
  it("is built by us from the checked link", () => {
    expect(embedSrc({ platform: "facebook", url: "https://www.facebook.com/reel/1708261330373296/" })).toBe("https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Freel%2F1708261330373296%2F&show_text=false");
    expect(embedSrc({ platform: "facebook", url: "https://www.facebook.com/spokanecitycouncil/posts/1039519218307154" })).toContain("/plugins/post.php?href=");
    expect(embedSrc({ platform: "instagram", url: "https://www.instagram.com/reel/DIylZNIgTtO/" })).toBe("https://www.instagram.com/reel/DIylZNIgTtO/embed/");
    expect(embedSrc({ platform: "youtube", url: "https://www.youtube.com/watch?v=jNQXAC9IVRw" })).toContain("https://www.youtube-nocookie.com/embed/jNQXAC9IVRw");
  });
  it("is nothing for an address that fails the check or names the wrong platform", () => {
    expect(embedSrc({ platform: "facebook", url: "https://facebook.com.example.com/reel/1708261330373296/" })).toBeNull();
    expect(embedSrc({ platform: "facebook", url: "https://www.instagram.com/p/CUbHfhpswxt/" })).toBeNull();
    expect(embedSrc({ platform: "facebook", url: "javascript:alert(1)" })).toBeNull();
  });
  it("opens in a frame that never crops", () => {
    expect(embedShape("youtube", "video")).toBe("wide");
    expect(embedShape("youtube", "reel")).toBe("tall");
    expect(embedShape("facebook", "video")).toBe("tall");
    expect(embedShape("facebook", "post")).toBe("post");
    expect(embedShape("instagram", "post")).toBe("measured");
  });
});

describe("how long a link shows", () => {
  it("ends 3, 7 or 30 days after it is added, 7 for anything else", () => {
    expect(Date.parse(showUntil("facebook", 3, NOW)) - NOW).toBe(3 * DAY);
    expect(Date.parse(showUntil("instagram", 30, NOW)) - NOW).toBe(30 * DAY);
    expect(Date.parse(showUntil("facebook", 365, NOW)) - NOW).toBe(7 * DAY);
  });
  it("keeps a YouTube link just inside YouTube's 30-day limit", () => {
    expect(Date.parse(showUntil("youtube", 30, NOW)) - NOW).toBe(LINKS.youtubeMaxMs);
    expect(LINKS.youtubeMaxMs).toBeLessThan(30 * DAY);
    expect(Date.parse(showUntil("youtube", 7, NOW)) - NOW).toBe(7 * DAY);
  });
  it("shows by 'show until', not by how old the post is", () => {
    // A post from 2019 added today is still showing; one whose time is up, or that was removed, is not.
    expect(linkShowing({ status: "live", show_until: showUntil("facebook", 7, NOW) }, NOW + 6 * DAY)).toBe(true);
    expect(linkShowing({ status: "live", show_until: showUntil("facebook", 7, NOW) }, NOW + 7 * DAY + 1)).toBe(false);
    expect(linkShowing({ status: "removed", show_until: showUntil("facebook", 7, NOW) }, NOW)).toBe(false);
  });
  it("prefills the nearest choice when the same post is added again", () => {
    expect(daysLeftChoice(new Date(NOW + 2 * DAY).toISOString(), NOW)).toBe(3);
    expect(daysLeftChoice(new Date(NOW + 6.5 * DAY).toISOString(), NOW)).toBe(7);
    expect(daysLeftChoice(new Date(NOW + 29 * DAY).toISOString(), NOW)).toBe(30);
  });
});

describe("share links and the Instagram check", () => {
  it("follows a redirect only to an allowed https host", () => {
    expect(nextHop("https://www.facebook.com/reel/1708261330373296/?rdid=x", "https://www.facebook.com/share/v/1C6Ut1hsyw/")).toContain("https://www.facebook.com/reel/1708261330373296/");
    expect(nextHop("/reel/1708261330373296/", "https://www.facebook.com/share/v/1C6Ut1hsyw/")).toBe("https://www.facebook.com/reel/1708261330373296/");
    for (const bad of ["http://www.facebook.com/reel/1/", "https://169.254.169.254/latest", "https://localhost/reel/1", "https://10.0.0.1/", "https://facebook.com.example.com/reel/1/", null]) {
      expect(nextHop(bad, "https://www.facebook.com/share/v/1C6Ut1hsyw/"), String(bad)).toBeNull();
    }
  });
  it("tells a missing Instagram post from an unclear answer", () => {
    expect(instagramVerdict(200, { html: "<blockquote></blockquote>" })).toBe("ok");
    expect(instagramVerdict(400, { error: { code: 24 } })).toBe("gone");
    expect(instagramVerdict(400, { error: { code: 2 } })).toBe("unknown");
    expect(instagramVerdict(0, null)).toBe("unknown");
  });
});

describe("the feed's social slots", () => {
  const link = (id: string, platform: string, external_id: string, added_at: string): FeedLink => ({ id, platform, external_id, added_at, url: "", kind: "video", headline: id, posted_by: "x", yt_title: null, yt_thumbnail_url: null });
  const item = (id: string, platform: string, external_id: string, published_at: string) => ({ id, platform, external_id, published_at });
  it("mixes picked links with Shorts and Bluesky posts, newest first", () => {
    const mixed = mixSocial([item("s1", "youtube", "aaaaaaaaaaa", "2026-12-22T10:00:00Z"), item("b1", "bluesky", "at://1", "2026-12-23T08:00:00Z")], [link("l1", "facebook", "1", "2026-12-22T12:00:00Z")]);
    expect(mixed.map((m) => (m.type === "link" ? m.link.id : m.item.id))).toEqual(["b1", "l1", "s1"]);
  });
  it("shows a picked YouTube video once when it is also a followed Short", () => {
    const mixed = mixSocial([item("s1", "youtube", "jNQXAC9IVRw", "2026-12-23T08:00:00Z")], [link("l1", "youtube", "jNQXAC9IVRw", "2026-12-22T12:00:00Z"), link("l1b", "youtube", "jNQXAC9IVRw", "2026-12-21T12:00:00Z")]);
    expect(mixed).toHaveLength(1);
    expect(mixed[0]).toMatchObject({ type: "link", link: { id: "l1" } });
  });
});

describe("an owner's Facebook share link", () => {
  const share = "https://www.facebook.com/share/v/1C6Ut1hsyw/";
  it("is switched on, and ends at the post a redirect leads to", () => {
    expect(LINKS.resolveShareLinks).toBe(true);
    expect(shareHop(302, "https://www.facebook.com/reel/1708261330373296/?rdid=x", share)).toMatchObject({ post: { kind: "reel", externalId: "1708261330373296", url: "https://www.facebook.com/reel/1708261330373296/" } });
  });
  it("asks for the full link on anything else: no redirect, a login page, a refusal, another site, a private address", () => {
    expect(shareHop(200, null, share)).toBeNull();
    expect(shareHop(403, null, share)).toBeNull();
    expect(shareHop(429, "https://www.facebook.com/reel/1708261330373296/", share)).toBeNull();
    expect(shareHop(302, "https://www.facebook.com/login/?next=x", share)).toBeNull();
    expect(shareHop(302, "https://facebook.com.example.com/reel/1708261330373296/", share)).toBeNull();
    expect(shareHop(302, "https://169.254.169.254/reel/1708261330373296/", share)).toBeNull();
    expect(shareHop(302, "https://www.instagram.com/reel/DIylZNIgTtO/", share)).toBeNull();
    expect(shareHop(302, share, share)).toBeNull();
  });
  it("only ever asks another share address, never a page", () => {
    expect(shareHop(301, "https://www.facebook.com/share/v/1C6Ut1hsyw/", "https://fb.watch/abc123/")).toEqual({ next: share });
    expect(LINKS.maxHops).toBe(2);
  });
});

describe("Facebook post width", () => {
  it("gives the player at least its minimum width and scales it down evenly on narrow cards, never up", () => {
    for (const [card, player, scale] of [[288, 350, 288 / 350], [328, 350, 328 / 350], [358, 358, 1], [398, 398, 1], [900, 750, 1]] as const) {
      expect(fbPostWidth(card)).toBe(player);
      expect(fbPostScale(card, player)).toBeCloseTo(scale, 5);
    }
    expect(fbPostScale(0, 350)).toBe(1);
  });
  it("asks Facebook for that width, for posts only", () => {
    const post = { platform: "facebook", url: "https://www.facebook.com/spokanecitycouncil/posts/1039519218307154" };
    expect(embedSrc(post, 288)).toMatch(/plugins\/post\.php\?href=.*&show_text=true&width=350$/);
    expect(embedSrc({ platform: "facebook", url: "https://www.facebook.com/reel/1708261330373296/" }, 288)).not.toContain("width=");
  });
});
