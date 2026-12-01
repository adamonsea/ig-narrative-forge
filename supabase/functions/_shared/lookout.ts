/**
 * Lookout sources and arrival word matching (source ingestion module, pure rules).
 *
 * A Lookout source is a broad or national outlet (BBC national, Bylines Network...).
 * On place-based feeds its stories only arrive when they name a place on the patch.
 * The flag lives in `scraping_config.lookout`; when unset, `lookoutByDefault` decides.
 * Shared with the app through `src/lib/lookout.ts`.
 */

/** National and broad outlets: Lookout unless the address is a known local section. */
export const NATIONAL_SITES = [
  "bbc.co.uk", "bbci.co.uk", "bbc.com", "theguardian.com", "independent.co.uk", "telegraph.co.uk",
  "dailymail.co.uk", "thesun.co.uk", "mirror.co.uk", "metro.co.uk", "express.co.uk", "inews.co.uk",
  "standard.co.uk", "sky.com", "itv.com", "channel4.com", "ft.com", "thetimes.co.uk", "huffingtonpost.co.uk",
  "reuters.com", "apnews.com", "cnn.com", "nytimes.com", "yahoo.com", "msn.com", "bylinesnetwork.org",
];

/** Networks with one section per region: articles must stay inside the configured section. */
export const REGIONAL_NETWORKS = ["bylinesnetwork.org"];

/** Paths on national sites that are genuinely local pages (e.g. BBC Sussex topic page). */
const LOCAL_PATHS: Record<string, RegExp> = {
  "bbc.co.uk": /^\/news\/(topics\/|england\/|uk-england-|localnews)/,
  "bbc.com": /^\/news\/(topics\/|england\/|uk-england-|localnews)/,
};

/** Everyday words that appear in any story; never a sign a story is local on their own. */
export const GENERIC_LOCAL_WORDS = new Set([
  "police", "community", "hospital", "nhs", "council", "school", "schools", "charity", "local", "news",
  "health", "fire", "ambulance", "court", "crime", "residents", "town", "city", "people", "business",
  "weather", "traffic", "road", "roads", "water", "family", "families", "children", "housing",
]);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function parse(url: string | null | undefined): URL | null {
  if (!url) return null;
  try { return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`); } catch { return null; }
}

const hostMatches = (host: string, list: string[]) =>
  list.find((d) => host === d || host.endsWith(`.${d}`)) ?? null;

/** Auto-detection: true for national/broad outlets, false for local pages and everything else. */
export function lookoutByDefault(feedUrl: string | null | undefined): boolean {
  const u = parse(feedUrl);
  if (!u) return false;
  const site = hostMatches(u.hostname.replace(/^www\./, "").toLowerCase(), NATIONAL_SITES);
  if (!site) return false;
  const local = LOCAL_PATHS[site];
  return !(local && local.test(u.pathname.toLowerCase()));
}

/** The owner's choice wins; otherwise auto-detect from the address. */
export function isLookout(config: { lookout?: unknown } | null | undefined, feedUrl: string | null | undefined): boolean {
  if (config && typeof config.lookout === "boolean") return config.lookout;
  return lookoutByDefault(feedUrl);
}

/** Place nouns every town has; on their own they never prove a national story is about this patch. */
const GENERIC_PLACE_WORDS = new Set([
  "pier", "prom", "promenade", "downs", "town", "hall", "old", "seafront", "beach", "harbour", "station",
  "high", "street", "centre", "center", "library", "park", "gardens", "garden", "church", "hospital",
  "college", "school", "museum", "theatre", "village", "square", "market", "bay", "castle", "the",
]);

export interface PatchPlaces {
  region?: string | null;
  nearby?: string[];
  landmarks?: string[];
  organizations?: string[];
  postcodes?: string[];
}

const isGenericPlace = (term: string) => term.toLowerCase().split(/\s+/).filter(Boolean).every((w) => GENERIC_PLACE_WORDS.has(w));

/** A proper-noun mention: whole words, first letter capitalised as written in the story ("Downs", never "ups and downs"). */
function mentionsProperName(text: string, name: string): boolean {
  const pattern = name.trim().split(/\s+/).map(escapeRegex).join("[\\s-]+");
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, "giu");
  for (const m of text.matchAll(re)) {
    const first = m[0][0]!;
    if (first !== first.toLowerCase() || /\d/.test(first)) return true;
  }
  return false;
}

/**
 * The place on the patch a Lookout story names, or null. A Lookout story enters a
 * place-based feed only when this finds one: the town, a nearby town, a postcode, or a
 * specific landmark or organisation. Generic place nouns ("pier", "town hall") never count.
 */
export function lookoutPlace(title: string, body: string, places: PatchPlaces): string | null {
  const text = `${title || ""} \n ${body || ""}`;
  for (const pc of places.postcodes ?? []) {
    const t = (pc ?? "").trim();
    if (t.length >= 2 && new RegExp(`(^|[^A-Za-z0-9])${escapeRegex(t)}(?=$|[^A-Za-z0-9])`, "i").test(text)) return t;
  }
  const names = [places.region ?? "", ...(places.nearby ?? []), ...(places.landmarks ?? []), ...(places.organizations ?? [])];
  for (const raw of names) {
    const n = (raw ?? "").replace(/\(.*?\)/g, "").trim();
    if (n.length < 3 || isGenericPlace(n)) continue;
    if (mentionsProperName(text, n)) return n;
  }
  return null;
}

/** True when a regional network's article belongs to a different region's section than the source. */
export function outsideNetworkSection(articleUrl: string | null | undefined, feedUrl: string | null | undefined): boolean {
  const a = parse(articleUrl), f = parse(feedUrl);
  if (!a || !f) return false;
  const host = (u: URL) => u.hostname.replace(/^www\./, "").toLowerCase();
  if (!hostMatches(host(f), REGIONAL_NETWORKS) || host(a) !== host(f)) return false;
  const section = f.pathname.split("/").filter(Boolean)[0]?.toLowerCase();
  if (!section || ["feed", "rss"].includes(section)) return false;
  return a.pathname.split("/").filter(Boolean)[0]?.toLowerCase() !== section;
}

/** Whole-word, case-insensitive: "prom" never matches "promise", "sovereign" never "sovereignty". */
export function mentionsTerm(text: string, term: string | null | undefined): boolean {
  const t = (term ?? "").trim();
  if (t.length < 2) return false;
  // A plain plural still counts ("exhibition" finds "exhibitions").
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(t.toLowerCase())}(?:s|es)?(?=$|[^\\p{L}\\p{N}])`, "iu").test(text.toLowerCase());
}

export const isGenericLocalWord = (term: string) => GENERIC_LOCAL_WORDS.has(term.trim().toLowerCase());

/** The site an address belongs to ("www.theargus.co.uk/news" → "theargus.co.uk"). */
export function siteOf(url: string | null | undefined): string | null {
  const u = parse(url);
  if (!u) return null;
  const parts = u.hostname.replace(/^www\./, "").toLowerCase().split(".").filter(Boolean);
  if (parts.length < 2) return parts[0] ?? null;
  const secondLevel = /^(co|org|gov|ac|com|net|ltd|plc|me|sch|nhs|police)$/;
  const take = parts.length >= 3 && secondLevel.test(parts[parts.length - 2]!) && parts[parts.length - 1]!.length === 2 ? 3 : 2;
  return parts.slice(-take).join(".");
}

/** True when the article is hosted on the same site as the source's address. */
export function sameSite(articleUrl: string | null | undefined, feedUrl: string | null | undefined): boolean {
  const a = siteOf(articleUrl), f = siteOf(feedUrl);
  return !!a && a === f;
}

/**
 * How one arriving story is checked. Trust (skip relevance checks) covers only articles on the
 * source's own site, never a national site. On place-based feeds a story must name a place on
 * the patch when its source is Lookout or the article itself sits on a national site, whatever
 * source gathered it.
 */
export function arrivalRule(input: {
  articleUrl: string | null | undefined;
  feedUrl: string | null | undefined;
  trusted: boolean;
  lookout: boolean;
  regional: boolean;
}): { trusted: boolean; placeGate: boolean } {
  const national = lookoutByDefault(input.articleUrl);
  const trusted = input.trusted && !national && sameSite(input.articleUrl, input.feedUrl);
  const placeGate = input.regional && (input.lookout || national);
  return { trusted, placeGate };
}

/** How much of a story the "opening" covers: headline plus roughly the first paragraphs. */
export const OPENING_CHARS = 600;

/**
 * Where a story names a place on the patch. "strong" = in the headline or opening, or named
 * twice or more; "weak" = only one late mention (needs a context check); null = none.
 */
export function placeEvidence(
  title: string, body: string, places: PatchPlaces,
): { place: string; strength: "strong" | "weak" } | null {
  const place = lookoutPlace(title, body, places);
  if (!place) return null;
  if (lookoutPlace(title, (body || "").slice(0, OPENING_CHARS), places)) return { place, strength: "strong" };
  const text = `${title || ""} \n ${body || ""}`;
  const pattern = place.trim().split(/\s+/).map(escapeRegex).join("[\\s-]+");
  const hits = text.match(new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, "gu"))?.length ?? 0;
  return { place, strength: hits >= 2 ? "strong" : "weak" };
}
