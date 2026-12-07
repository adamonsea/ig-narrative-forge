// Regression tests locking in the fix for the silent scraping outage:
//  (1) uk_local / generic slug-style article URLs must be detected on index pages
//      (the brittle /article|story|post/ pattern previously found 0 links and the
//       run was logged as a success).
//  (2) Auto-learned profiles must never disable RSS via skip:['rss'].
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { FastTrackScraper } from "../fast-track-scraper.ts";

function makeScraper(family: string) {
  const stubSupabase = {} as any;
  const scraper = new FastTrackScraper(stubSupabase) as any;
  scraper.domainProfile = { family, scrapingStrategy: { preferred: "html", skip: [] } };
  return scraper;
}

const indexHtml = `
  <html><body>
    <a href="https://eastbournereporter.co.uk/eastbourne-pier-reopens-after-fire/">Pier reopens</a>
    <a href="https://eastbournereporter.co.uk/council-approves-new-cycle-lane-plan/">Cycle lane</a>
    <a href="https://eastbournereporter.co.uk/about/">About</a>
    <a href="https://eastbournereporter.co.uk/contact">Contact</a>
    <a href="https://twitter.com/someone">Twitter</a>
  </body></html>`;

Deno.test("uk_local slug-style article links are detected on index pages", () => {
  const scraper = makeScraper("uk_local");
  const links: string[] = scraper.extractArticleLinksFromIndex(
    indexHtml,
    "https://eastbournereporter.co.uk/",
  );
  assert(
    links.some((l) => l.includes("eastbourne-pier-reopens-after-fire")),
    `expected slug article link, got: ${JSON.stringify(links)}`,
  );
  assert(
    links.some((l) => l.includes("council-approves-new-cycle-lane-plan")),
    `expected second slug article link, got: ${JSON.stringify(links)}`,
  );
  // Boilerplate single-word pages must NOT be treated as articles.
  assert(!links.some((l) => l.endsWith("/about/")));
  assert(!links.some((l) => l.endsWith("/contact")));
  // External links must be excluded.
  assert(!links.some((l) => l.includes("twitter.com")));
});

Deno.test("generic family also falls back to slug detection", () => {
  const scraper = makeScraper("custom");
  const links: string[] = scraper.extractArticleLinksFromIndex(
    indexHtml,
    "https://eastbournereporter.co.uk/",
  );
  assert(links.length >= 2, `expected slug fallback to find links, got: ${JSON.stringify(links)}`);
});

// Exercise the real strategy ladder, replacing only network reads and extraction.
function rssFixture(preferred = "rss", discovered = true) {
  const scraper = makeScraper("custom");
  scraper.baseUrl = "https://example.org/news/";
  scraper.domainProfile.scrapingStrategy.preferred = preferred;
  const quiet = { success: true, articles: [], articlesFound: 2, articlesScraped: 0,
    errors: [], method: "rss", metadata: { no_eligible_items: true } };
  const fresh = { success: true, articles: [{ title: "Fresh page story" }],
    articlesFound: 1, articlesScraped: 1, errors: [], method: "html" };
  let pageReads = 0;
  scraper.retryStrategy = {
    quickAccessibilityCheck: async () => ({ accessible: true }),
    fetchWithDomainSpecificStrategy: async () => "fixture",
  };
  scraper.tryFastRSSStrategy = async () => quiet;
  scraper.tryStructuredDataExtraction = async () => ({ ...quiet, success: false, metadata: {} });
  scraper.extractFeedLinks = () => discovered ? ["https://example.org/feed/"] : [];
  scraper.parseFastRSSContent = async () => quiet;
  scraper.parseFastHTMLArticles = async () => { pageReads++; return fresh; };
  return { scraper, quiet, fresh, pageReads: () => pageReads };
}

for (const preferred of ["rss", "other", "html"]) {
  Deno.test(`${preferred} strategy: stale RSS cannot hide fresh page stories`, async () => {
    const fixture = rssFixture(preferred);
    const result = await fixture.scraper.executeScrapingStrategy();
    assertEquals(result, fixture.fresh);
    assertEquals(fixture.pageReads(), 1);
  });
}

Deno.test("standard WordPress stale feed still falls through to the page", async () => {
  const fixture = rssFixture("html", false);
  assertEquals(await fixture.scraper.executeScrapingStrategy(), fixture.fresh);
  assertEquals(fixture.pageReads(), 1);
});

Deno.test("quiet RSS is retained when the page also has no eligible stories", async () => {
  const fixture = rssFixture();
  fixture.scraper.parseFastHTMLArticles = async () => ({ ...fixture.quiet, success: false, method: "html", metadata: {} });
  assertEquals(await fixture.scraper.executeScrapingStrategy(), fixture.quiet);
});

Deno.test("fresh RSS still stops before page extraction", async () => {
  const fixture = rssFixture();
  const freshRss = { ...fixture.fresh, method: "rss" };
  fixture.scraper.tryFastRSSStrategy = async () => freshRss;
  assertEquals(await fixture.scraper.executeScrapingStrategy(), freshRss);
  assertEquals(fixture.pageReads(), 0);
});

Deno.test("a stale discovered feed does not hide a later fresh feed", async () => {
  const fixture = rssFixture("html");
  fixture.scraper.extractFeedLinks = () => ["https://example.org/old.xml", "https://example.org/new.xml"];
  const freshRss = { ...fixture.fresh, method: "rss" };
  fixture.scraper.parseFastRSSContent = async (_xml: string, url: string) =>
    url.endsWith("new.xml") ? freshRss : fixture.quiet;
  assertEquals(await fixture.scraper.executeScrapingStrategy(), freshRss);
  assertEquals(fixture.pageReads(), 0);
});

Deno.test("preferred stale RSS still allows fresh structured data", async () => {
  const fixture = rssFixture();
  fixture.scraper.tryStructuredDataExtraction = async () => fixture.fresh;
  assertEquals(await fixture.scraper.executeScrapingStrategy(), fixture.fresh);
  assertEquals(fixture.pageReads(), 0);
});
