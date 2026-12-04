import { describe, expect, it } from "vitest";
import { ownScope, underOwnScope, isThinSnippet, pageLead } from "../../supabase/functions/_shared/ownContent";

describe("Own source scope", () => {
  it("covers only the address the owner gave, not the rest of the site", () => {
    const s = ownScope("https://www.client.org/insights/feed/")!;
    expect(s).toEqual({ host: "client.org", path: "/insights/" });
    expect(underOwnScope("https://client.org/insights/a-post", s)).toBe(true);
    expect(underOwnScope("https://client.org/shop/item", s)).toBe(false);
    expect(underOwnScope("https://client.org/insights/", s)).toBe(false);
    expect(underOwnScope("https://other.org/insights/a-post", s)).toBe(false);
  });
  it("lets a category feed bring in the posts it lists from the same blog", () => {
    const s = ownScope("https://wordpress.org/news/category/releases/feed/")!;
    expect(s.path).toBe("/news/");
    expect(underOwnScope("https://wordpress.org/news/2026/12/a-post/", s)).toBe(true);
    expect(underOwnScope("https://wordpress.org/plugins/x/", s)).toBe(false);
  });
  it("treats a page address as its folder", () => {
    expect(ownScope("client.org/journal/index.xml")!.path).toBe("/journal/");
    expect(ownScope("https://client.org/blog")!.path).toBe("/");
  });
});

describe("Thin RSS", () => {
  it("flags short or cut-off snippets", () => {
    expect(isThinSnippet("Short teaser […]")).toBe(true);
    expect(isThinSnippet(Array(50).fill("word").join(" ") + ".")).toBe(false);
  });
  it("reads the page's own picture and first paragraph", () => {
    const html = `<meta property="og:image" content="https://client.org/p.jpg"><article><p>Hi</p><p>${Array(25).fill("real").join(" ")}</p></article>`;
    const lead = pageLead(html);
    expect(lead.image).toBe("https://client.org/p.jpg");
    expect(lead.paragraph?.startsWith("real")).toBe(true);
  });
});
