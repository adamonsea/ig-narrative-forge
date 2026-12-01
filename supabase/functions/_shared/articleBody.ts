/**
 * Article body only (source ingestion module, pure rules).
 *
 * Scraped pages carry furniture: menus, "related stories", "more from", promo boxes,
 * footers and links to other stories. Only the headline, standfirst and body paragraphs
 * describe the story, so place matching and storage use only those.
 */

/** HTML blocks that are never part of the story itself. */
const FURNITURE_TAGS = ["nav", "header", "footer", "aside", "form", "noscript", "svg", "button"];
const FURNITURE_HINT =
  /(related|more-?from|more-?on|recommend|promo|newsletter|most-?read|most-?popular|top-?stories|trending|sidebar|breadcrumb|share|social|links-?block|tag-?list|topic-?list|also-?like|read-?next|outbrain|taboola|teaser|onward|footer|masthead|navigation)/i;

/** Remove page furniture from article HTML before text is taken from it. */
export function stripFurnitureHtml(html: string): string {
  let out = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  for (const tag of FURNITURE_TAGS) {
    out = out.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, "gi"), " ");
  }
  // Sections, divs and lists whose class, id, role or data-component names them as furniture.
  out = out.replace(
    /<(section|div|ul|ol|li|aside)\b([^>]*)>([\s\S]*?)<\/\1>/gi,
    (whole, _tag, attrs: string) => {
      const marks = (attrs.match(/(?:class|id|role|data-component|data-testid|aria-label)\s*=\s*"([^"]*)"/gi) ?? []).join(" ");
      return marks && FURNITURE_HINT.test(marks) ? " " : whole;
    },
  );
  return out;
}

/** Headings that start the furniture after a story; everything from here on is dropped. */
const TAIL_MARKERS = [
  "Related internet links", "Related topics", "Related stories", "Related articles", "Related content",
  "More on this story", "More from", "More stories", "Top stories", "Most read", "Most popular",
  "You may also like", "You might also like", "Read next", "Recommended", "Information about BBC links",
  "Follow BBC", "Listen to BBC", "Send your story ideas", "Get in touch", "Sign up for our",
  "Share this article", "Around the BBC", "Elsewhere on the BBC",
];

/** Menu wording that ends a navigation run at the top of a page. */
const HEAD_MARKERS = /(Skip to (?:main )?content|Close menu|Local News(?: [A-Z][a-z]+){1,2}|Accessibility links)\s/g;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The story text only: drops a menu run at the start and everything from the first
 * furniture heading after the opening. Works on plain text from any reader.
 */
export function articleBodyText(text: string): string {
  if (!text) return text;
  let body = text;
  // Leading menus: cut up to the last menu marker in the first 1,200 characters.
  let cut = -1;
  for (const m of body.slice(0, 1200).matchAll(HEAD_MARKERS)) cut = (m.index ?? 0) + m[0].length;
  if (cut > 0 && body.length - cut > 200) body = body.slice(cut);
  // Trailing furniture: first marker after the opening 200 characters.
  const re = new RegExp(`(?:^|[\\s.!?"”'])(${TAIL_MARKERS.map(esc).join("|")})\\b`, "g");
  for (const m of body.matchAll(re)) {
    const at = (m.index ?? 0);
    if (at >= 200) { body = body.slice(0, at + (m[0].length - m[1]!.length)); break; }
  }
  return body.trim();
}
