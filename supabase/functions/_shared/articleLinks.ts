/**
 * Article link rules for listing pages (source ingestion module, pure rules).
 * Used when a site has no profile of its own, so every rule here must hold for any publisher.
 */

/** Sections that are never reporting: discussion boards, adverts, accounts. */
const NOT_REPORTING = /\/(forums?|jobs?|job[_-]finder|classifieds?|competitions?|offers?|shop|store|users?|profile|login|account|logbook|photos?|tags?|category|author)\//;

const RULES: RegExp[] = [
  // /news/some-long-slug
  /\/(article|story|post|news)\/[a-z0-9-]{10,}\/?$/,
  // /four-or-more-word-slug
  /\/[a-z0-9]+(?:-[a-z0-9]+){3,}\/?$/,
];

/** Rules added later; these also respect NOT_REPORTING so they never widen into boards or adverts. */
const WIDER_RULES: RegExp[] = [
  // Slugs joined by underscores as well as hyphens, with characters such as "+" (climbing grades).
  /\/[a-z0-9+]+(?:[-_]+[a-z0-9+]+){3,}\/?$/,
  // A news or articles section, any depth (dated folders, sub-sections), ending in the story's own number.
  /\/(news|articles?|stor(?:y|ies)|features?|posts?|blog)\/(?:[^/]+\/)*[a-z0-9][a-z0-9_+-]*[-_]\d{3,}\/?$/,
];

/** True when a path on a listing page looks like one story rather than a section or a tool. */
export function looksLikeArticlePath(pathname: string): boolean {
  const path = pathname.toLowerCase();
  if (RULES.some((rule) => rule.test(path))) return true;
  if (NOT_REPORTING.test(path)) return false;
  return WIDER_RULES.some((rule) => rule.test(path));
}

/** Site-map addresses that are never stories (discussion boards, tag and author lists, files). */
export function isNonArticleSitemapUrl(url: string): boolean {
  const p = url.toLowerCase();
  return /\/(tag|category|author|page|forums?)\//.test(p) || /\.(jpg|png|pdf|xml)$/.test(p);
}

/** True when fetched text is really undecoded compressed bytes, not a page. */
export function looksUndecoded(content: string): boolean {
  const head = content.slice(0, 600);
  let bad = 0;
  for (const ch of head) if (ch === '\uFFFD' || (ch < ' ' && ch !== '\n' && ch !== '\r' && ch !== '\t')) bad++;
  return head.length > 0 && bad / head.length > 0.1;
}
