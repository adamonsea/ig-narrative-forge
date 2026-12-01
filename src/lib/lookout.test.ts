// run with: bun test ./src/lib/lookout.test.ts
import { describe, expect, it } from "bun:test";
import { arrivalRule, sameSite, siteOf, isLookout, lookoutByDefault, lookoutPlace, mentionsTerm, outsideNetworkSection, isGenericLocalWord } from "./lookout";
import { mapIsolated } from "../../supabase/functions/_shared/sourceIsolation.ts";
import { calculateRegionalRelevance } from "../../supabase/functions/_shared/region-config.ts";

const PATCH = {
  region: "Eastbourne",
  nearby: ["seaford", "polegate", "hailsham"],
  landmarks: ["prom", "pier", "downs", "town hall", "Beachy Head", "Sovereign Harbour"],
  organizations: ["Eastbourne District General Hospital (DGH)"],
  postcodes: ["BN21"],
};

describe("Lookout auto-detection", () => {
  it("marks national feeds as Lookout", () => {
    expect(lookoutByDefault("https://feeds.bbci.co.uk/news/science_and_environment/rss.xml")).toBe(true);
    expect(lookoutByDefault("https://www.bbc.co.uk/news")).toBe(true);
    expect(lookoutByDefault("https://www.bylinesnetwork.org/sussex/feed/")).toBe(true);
  });
  it("leaves local pages and local outlets alone", () => {
    expect(lookoutByDefault("https://www.bbc.co.uk/news/topics/c51z9jlylxlt")).toBe(false);
    expect(lookoutByDefault("https://www.theargus.co.uk/local-news/eastbourne-news/")).toBe(false);
    expect(lookoutByDefault("https://eastbourne.news")).toBe(false);
  });
  it("the owner's choice wins over auto-detection", () => {
    expect(isLookout({ lookout: false }, "https://www.bbc.co.uk/news")).toBe(false);
    expect(isLookout({ lookout: true }, "https://eastbourne.news")).toBe(true);
    expect(isLookout(null, "https://www.bbc.co.uk/news")).toBe(true);
  });
});

describe("Lookout place gate", () => {
  it("drops stories that name nowhere on the patch", () => {
    expect(lookoutPlace("Lake District charity aims to help young jobseekers", "A community project in Cumbria.", PATCH)).toBeNull();
    expect(lookoutPlace("Wildflowers in Teesdale protected", "The pier and town hall in Durham were lit up.", PATCH)).toBeNull();
    expect(lookoutPlace("Markets have their ups and downs", "Investors made promises about sovereignty.", PATCH)).toBeNull();
  });
  it("keeps stories that name the town, a nearby town, a landmark or a postcode", () => {
    expect(lookoutPlace("Lifeboat called out", "Crews launched from Eastbourne on Sunday.", PATCH)).toBe("Eastbourne");
    expect(lookoutPlace("Road closed", "The A27 near Polegate was shut.", PATCH)).toBe("polegate");
    expect(lookoutPlace("Cliff fall", "A walker was rescued at Beachy Head.", PATCH)).toBe("Beachy Head");
    expect(lookoutPlace("Homes plan", "Land in BN21 could be used.", PATCH)).toBe("BN21");
    expect(lookoutPlace("Hospital beds", "Eastbourne District General Hospital opened a ward.", PATCH)).not.toBeNull();
  });
});

describe("Regional network sections", () => {
  const feed = "https://www.bylinesnetwork.org/sussex/feed/";
  it("drops another region's article", () => {
    expect(outsideNetworkSection("https://www.bylinesnetwork.org/east-anglia/beyond-medication/", feed)).toBe(true);
    expect(outsideNetworkSection("https://www.bylinesnetwork.org/west-england/new-parts-of-people/", feed)).toBe(true);
  });
  it("keeps the configured region and leaves other sites alone", () => {
    expect(outsideNetworkSection("https://www.bylinesnetwork.org/sussex/a-story/", feed)).toBe(false);
    expect(outsideNetworkSection("https://www.theargus.co.uk/news/123/", "https://www.theargus.co.uk/local-news/eastbourne-news/")).toBe(false);
  });
});

describe("Whole-word arrival matching", () => {
  it("never matches inside longer words", () => {
    expect(mentionsTerm("they promise to promote it", "prom")).toBe(false);
    expect(mentionsTerm("a row over sovereignty", "sovereign")).toBe(false);
    expect(mentionsTerm("a walk along the prom", "prom")).toBe(true);
    expect(mentionsTerm("Sovereign Harbour marina", "sovereign harbour")).toBe(true);
    expect(mentionsTerm("three new exhibitions", "exhibition")).toBe(true);
  });
  it("treats everyday words as generic", () => {
    for (const w of ["police", "community", "hospital", "NHS"]) expect(isGenericLocalWord(w)).toBe(true);
    expect(isGenericLocalWord("Beachy Head")).toBe(false);
  });
  it("a story naming no place with only generic words scores nothing", () => {
    const cfg = { keywords: ["police", "community", "hospital", "nhs", "prom"], region_name: "Eastbourne", landmarks: [], postcodes: [], organizations: [] };
    expect(calculateRegionalRelevance("NHS hospital and police promise community support in Leeds.", "Leeds update", cfg, "national")).toBeLessThan(3);
  });
});

describe("Trust covers only the source's own site", () => {
  const argus = "https://www.theargus.co.uk/news/local/eastbourne/";
  it("keeps trust for the source's own articles", () => {
    expect(arrivalRule({ articleUrl: "https://www.theargus.co.uk/news/123.story/", feedUrl: argus, trusted: true, lookout: false, regional: true }))
      .toEqual({ trusted: true, placeGate: false });
  });
  it("drops trust for another site's article stored under the source", () => {
    expect(arrivalRule({ articleUrl: "https://www.eastbourneherald.co.uk/news/x", feedUrl: argus, trusted: true, lookout: false, regional: true }).trusted).toBe(false);
  });
  it("always place-checks national articles, whatever source gathered them", () => {
    expect(arrivalRule({ articleUrl: "https://www.bbc.co.uk/news/articles/cxyz", feedUrl: argus, trusted: true, lookout: false, regional: true }))
      .toEqual({ trusted: false, placeGate: true });
  });
  it("no place gate on subject feeds", () => {
    expect(arrivalRule({ articleUrl: "https://www.bbc.co.uk/news/articles/cxyz", feedUrl: "https://www.bbc.co.uk/news", trusted: false, lookout: true, regional: false }).placeGate).toBe(false);
  });
  it("reads sites with two-part endings", () => {
    expect(siteOf("https://news.theargus.co.uk/a")).toBe("theargus.co.uk");
    expect(sameSite("https://www.eastbourneunltd.co.uk/x", "eastbourneunltd.co.uk")).toBe(true);
    expect(sameSite("https://www.bbc.co.uk/news/x", "https://www.eastbourneunltd.co.uk")).toBe(false);
  });
});

describe("Parallel sources never share a scraper", () => {
  class StatefulScraper {
    baseUrl = "";
    async scrape(feedUrl: string, delay: number) {
      this.baseUrl = feedUrl;
      await new Promise((r) => setTimeout(r, delay));
      return [`${this.baseUrl}/article`];
    }
  }
  const sources = [
    { url: "https://www.bbc.co.uk/news", delay: 30 },
    { url: "https://www.theargus.co.uk/news", delay: 5 },
    { url: "https://www.eastbourneunltd.co.uk", delay: 15 },
  ];
  it("one shared scraper mixes sources up (the old bug)", async () => {
    const shared = new StatefulScraper();
    const out = await Promise.all(sources.map((s) => shared.scrape(s.url, s.delay)));
    expect(out.some((urls, i) => !urls[0]!.startsWith(sources[i]!.url))).toBe(true);
  });
  it("each source keeps only its own articles", async () => {
    const out = await Promise.all(mapIsolated(sources, () => new StatefulScraper(), (s, sc) => sc.scrape(s.url, s.delay)));
    out.forEach((urls, i) => expect(urls[0]!.startsWith(sources[i]!.url)).toBe(true));
  });
});

import { readFileSync } from "node:fs";
import { articleBodyText, stripFurnitureHtml, placeEvidence } from "./lookout";

const FOREMAN = readFileSync(new URL("./__fixtures__/bbc-foreman.txt", import.meta.url), "utf8");
const FOREMAN_TITLE = "Lindsay and Craig Foreman back on hunger strike in Iran prison";

describe("Article body only", () => {
  it("drops the BBC menu and the related links that named Eastbourne", () => {
    expect(FOREMAN).toContain("Charity in Eastbourne");
    const body = articleBodyText(FOREMAN);
    expect(body.slice(0, 120)).toContain("Lindsay and Craig Foreman have been detained");
    expect(body).toContain("Lindsay and Craig Foreman, from East Sussex");
    expect(body).toContain("home with their family");
    expect(body).not.toContain("Eastbourne");
    expect(body).not.toContain("Close menu");
  });

  it("keeps the Foreman story out of Eastbourne once only the story is read", () => {
    expect(placeEvidence(FOREMAN_TITLE, FOREMAN, PATCH)).not.toBeNull(); // the old, cluttered text matched
    expect(placeEvidence(FOREMAN_TITLE, articleBodyText(FOREMAN), PATCH)).toBeNull();
  });

  it("removes nav, footer and related boxes from HTML but keeps body paragraphs", () => {
    const html = `<nav>Eastbourne news</nav><article><h1>Bus strike</h1><p>Drivers walked out.</p>
      <div class="related-stories"><a>Charity in Eastbourne</a></div></article><footer>Seaford</footer>`;
    const out = stripFurnitureHtml(html);
    expect(out).toContain("Drivers walked out.");
    expect(out).not.toContain("Eastbourne");
    expect(out).not.toContain("Seaford");
  });

  it("leaves a story without furniture untouched", () => {
    const text = "Drivers in Eastbourne walked out today over pay. The strike affects routes to Seaford.";
    expect(articleBodyText(text)).toBe(text);
  });
});

describe("Place evidence", () => {
  const filler = "The council said work would continue next year. ".repeat(20);
  it("counts the headline or opening fully", () => {
    expect(placeEvidence("Eastbourne bus strike", filler, PATCH)?.strength).toBe("strong");
    expect(placeEvidence("Bus strike", `Drivers in Polegate walked out. ${filler}`, PATCH)?.strength).toBe("strong");
  });
  it("marks one late, isolated mention as weak so it gets a context check", () => {
    expect(placeEvidence("Iran couple on hunger strike", `${filler} A vigil was once held in Eastbourne.`, PATCH)?.strength).toBe("weak");
  });
  it("counts repeated later mentions as strong", () => {
    expect(placeEvidence("Bus strike", `${filler} Eastbourne routes stop. Eastbourne depot shut.`, PATCH)?.strength).toBe("strong");
  });
});
