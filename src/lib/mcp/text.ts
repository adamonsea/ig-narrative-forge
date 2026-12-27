// Small pure helpers for what the Studio tools say back.
const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", pound: "£" };

/** Titles arrive from source pages with entities such as &quot; and &#039; still in them. */
export function decodeEntities(value: string | null | undefined): string {
  let text = value ?? "";
  // Twice, because some sources encode twice (&amp;quot;).
  for (let pass = 0; pass < 2; pass++) {
    text = text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
      if (body[0] === "#") {
        const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
      }
      return NAMED[body.toLowerCase()] ?? whole;
    });
  }
  return text.replace(/\s+/g, " ").trim();
}

/** The ids asked for that were not found, in the order given. */
export function missingIds(asked: readonly string[], found: readonly string[]): string[] {
  const have = new Set(found);
  return asked.filter((id) => !have.has(id));
}

export const settingsUrl = (slug: string, section: string) => `https://curatr.pro/dashboard/topic/${encodeURIComponent(slug)}/settings/${section}`;
