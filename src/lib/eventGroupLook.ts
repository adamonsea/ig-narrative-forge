import { categorizeEvent, SPARE_EVENT_CATEGORIES, type EventCategoryKey } from "./eventCategories";
import { colourSetById } from "./illustrationColourSets";

const HEX = /^#[0-9a-f]{6}$/i;

/** The category illustration a group reuses by its name, or null when none fits (a picture is made once). */
export function groupArtCategory(name: string): EventCategoryKey | null {
  const key = categorizeEvent({ title: name }, SPARE_EVENT_CATEGORIES);
  return key === "other" ? null : key;
}

/** What a theme card draws: a saved picture, an owner-picked or matching category, or nothing (unchanged card). */
export function groupArt(g: { name: string; art_category?: string | null; art_image_url?: string | null }):
  { imageUrl: string } | { category: string } | null {
  if (g.art_image_url) return { imageUrl: g.art_image_url };
  const category = g.art_category ?? groupArtCategory(g.name);
  return category ? { category } : null;
}

/** The feed's own colours, as swatches: brand colour first, then illustration colours. No free picker. */
export function feedSwatches(t: { illustration_primary_color?: string | null; branding_config?: Record<string, unknown> | null }): string[] {
  const cfg = t.branding_config ?? {};
  const set = colourSetById(cfg["illustration_color_set"]);
  const palette = Array.isArray(cfg["illustration_color_palette"]) ? cfg["illustration_color_palette"] : [];
  const all = [cfg["primary_color"], t.illustration_primary_color, ...palette, ...(set?.colours ?? [])];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of all) {
    if (typeof c !== "string" || !HEX.test(c)) continue;
    const k = c.toLowerCase();
    if (seen.has(k) || k === "#ffffff" || k === "#000000") continue;
    seen.add(k);
    out.push(c.toUpperCase());
  }
  return out.slice(0, 8);
}
