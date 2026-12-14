/**
 * Other sources that listed the same event (from `event_more_sources` in the reader
 * event lists). Pure: keeps only web links, drops the card's own source, one per name.
 */
export interface EventSourceCredit { name: string; url: string }

export function eventMoreSources(
  primary: { source_name?: string | null | undefined; source_url?: string | null | undefined },
  more: unknown,
  max = 3,
): EventSourceCredit[] {
  if (!Array.isArray(more)) return [];
  const seen = new Set<string>([(primary.source_name ?? "").trim().toLowerCase()]);
  const out: EventSourceCredit[] = [];
  for (const m of more) {
    const name = typeof m?.name === "string" ? m.name.trim() : "";
    const url = typeof m?.url === "string" ? m.url.trim() : "";
    const key = name.toLowerCase();
    if (!name || !/^https?:\/\//i.test(url) || url === primary.source_url || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, url });
    if (out.length >= max) break;
  }
  return out;
}
