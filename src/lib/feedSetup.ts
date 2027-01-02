// Shared rules for creating a feed from one sentence (or by hand).
// Pure functions only, so the setup decisions are testable.
import { FEATURES } from './featureFlags';

export type PictureChoice = 'editorial_illustrative' | 'editorial_photographic' | 'illustrated_icon' | 'source';

export interface FeedSetupDraft {
  name: string;
  topic_type: 'regional' | 'keyword';
  region: string | null;
  description: string;
  keywords: string[];
  negative_keywords: string[];
  colour: string;
  pictures: PictureChoice;
  welcome: string;
  brand_or_fandom: boolean;
  family_safe: boolean;
  autopilot: boolean;
  /** Who the feed is for (fast setup, question 2). No answer = as before. */
  audience?: Audience;
}

export type Audience = 'customers' | 'team' | 'community';
export const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'customers', label: 'Customers' },
  { value: 'team', label: 'My team' },
  { value: 'community', label: 'A community' },
];

/** Reading level for the writer. No answer stays beginner, exactly as before. */
export function expertiseFor(audience?: Audience): 'beginner' | 'intermediate' {
  return audience === 'team' ? 'intermediate' : 'beginner';
}

const AUDIENCE_SENTENCE: Record<Audience, string> = {
  customers: 'For customers.',
  team: 'For an internal team.',
  community: 'For a community.',
};
const DESCRIPTION_MAX = 200;
/** The description sent to source finding: one plain sentence on the audience, only if it fits. */
export function findingDescription(d: Pick<FeedSetupDraft, 'description' | 'audience'>): string {
  if (!d.audience) return d.description;
  const joined = `${d.description.trim()} ${AUDIENCE_SENTENCE[d.audience]}`.trim();
  return joined.length <= DESCRIPTION_MAX ? joined : d.description;
}

const AUDIENCE_PLAYBACK: Record<Audience, string> = {
  customers: 'your customers',
  team: 'your team',
  community: 'your community',
};
/** The preview's top line, from the real number of chosen sources. */
export function playbackLine(count: number, audience?: Audience): string {
  if (count <= 0) return 'No sources yet.';
  const sources = count === 1 ? '1 source.' : `${count} sources.`;
  return audience ? `${sources} One feed for ${AUDIENCE_PLAYBACK[audience]}.` : `${sources} One feed.`;
}

/** A website someone typed: its full address and bare host, or null when it isn't one. */
export function siteFromText(raw: string): { url: string; host: string } | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const parsed = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if (!parsed.hostname.includes('.')) return null;
    return { url: parsed.toString(), host: hostOf(parsed.toString()) };
  } catch {
    return null;
  }
}
export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return url.toLowerCase(); }
}
export const ADDED_BY_YOU = 'Added by you';
export function typedSource(site: { url: string; host: string }) {
  return { url: site.url, source_name: site.host, type: 'News', confidence_score: 70, rationale: ADDED_BY_YOU };
}

/**
 * Sites the owner typed always stay: first, chosen, and never ranked out. A suggestion
 * for the same site (same host) is dropped in favour of the typed one.
 */
export function withTypedSites<T extends { url: string }>(typed: T[], found: { list: T[]; picked: Set<string> }) {
  const mine: T[] = [];
  for (const t of typed) if (!mine.some((m) => hostOf(m.url) === hostOf(t.url))) mine.push(t);
  const hosts = new Set(mine.map((t) => hostOf(t.url)));
  const rest = found.list.filter((s) => !hosts.has(hostOf(s.url)));
  const picked = new Set<string>(mine.map((t) => t.url));
  for (const s of rest) if (found.picked.has(s.url)) picked.add(s.url);
  return { list: [...mine, ...rest], picked };
}

/** Admins may build a private demo; everyone else builds as before. */
export function feedIsPublic(isAdmin: boolean, privateDemo: boolean): boolean {
  return !(isAdmin && privateDemo);
}
/** Where "See your feed" / "See the demo" opens. */
export function seeFeedPath(slug: string, isPrivate: boolean): string {
  return isPrivate ? `/studio/preview/${slug}` : `/@${slug}`;
}
/** The honest build result. Quiet sources are never called broken and never hidden. */
export function storiesLine(withStories: number, total: number): string | null {
  if (total <= 0) return null;
  const n = Math.max(0, Math.min(withStories, total));
  return `Stories from ${n} of ${total} source${total === 1 ? '' : 's'} so far.${n < total ? ' Quiet ones are checked again.' : ''}`;
}

export const PICTURE_LABELS: Record<PictureChoice, string> = {
  editorial_illustrative: 'Illustrated',
  editorial_photographic: 'Photographic',
  illustrated_icon: 'Simple graphics',
  source: 'Source photos',
};

export const BRAND_COLOURS = ['#2563EB', '#0F766E', '#B91C1C', '#C2410C', '#7C3AED', '#BE185D', '#15803D', '#1E3A5F'];

/** URL-safe feed address. Accents are folded, so "Pokémon" becomes "pokemon". */
export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Next name to try when a feed address is taken: "Name", "Name 2", "Name 3"… */
export function nameCandidate(base: string, attempt: number): string {
  const clean = base.trim().replace(/\s+/g, ' ').slice(0, 56);
  return attempt <= 1 ? clean : `${clean} ${attempt}`;
}

/** Adds a term to a list once (case-insensitive), lower-cased and trimmed. */
export function addTerm(list: string[], term: string): string[] {
  const t = term.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);
  if (!t || list.some((x) => x.toLowerCase() === t)) return list;
  return [...list, t];
}

/** Turns the server's suggestion into an editable draft. New feeds get Autopilot on. */
export function draftFromSuggestion(s: {
  name: string; topic_type: 'regional' | 'keyword'; region: string | null; description: string;
  keywords: string[]; negative_keywords: string[]; colour: string; illustration_style: string;
  welcome: string; brand_or_fandom: boolean; family_safe: boolean;
}, nameOverride?: string): FeedSetupDraft {
  return {
    name: (nameOverride ?? s.name).slice(0, 60),
    topic_type: s.topic_type,
    region: s.region,
    description: s.description,
    keywords: s.keywords,
    negative_keywords: s.negative_keywords,
    colour: s.colour,
    // Brand/fandom feeds keep the source's own photos; characters and logos are never drawn.
    pictures: s.brand_or_fandom ? 'source' : (s.illustration_style as PictureChoice),
    welcome: s.welcome,
    brand_or_fandom: s.brand_or_fandom,
    family_safe: FEATURES.familySafe && s.family_safe,
    autopilot: true,
  };
}

/** The columns a new feed is created with. Never touches existing feeds. */
export function topicInsertFromDraft(d: FeedSetupDraft, slug: string, userId: string) {
  return {
    name: d.name.trim().slice(0, 60),
    slug,
    topic_type: d.region ? d.topic_type : 'keyword',
    region: d.topic_type === 'regional' ? d.region : null,
    description: d.description || null,
    keywords: d.keywords.length > 0 ? d.keywords : [d.name.trim().toLowerCase()],
    negative_keywords: d.negative_keywords,
    audience_expertise: expertiseFor(d.audience),
    illustration_primary_color: d.colour,
    illustration_style: d.pictures === 'source' ? 'illustrated_icon' : d.pictures,
    branding_config: { subheader: d.welcome.trim().slice(0, 110) },
    // Family-safe is parked (docs/parked-features.md): new feeds keep the column default while it's off.
    ...(FEATURES.familySafe ? { family_safe: d.family_safe } : {}),
    brand_safe_pictures: d.brand_or_fandom,
    // Autopilot: written stories publish straight away (the story writer reads this flag).
    auto_simplify_enabled: d.autopilot,
    is_active: true,
    is_public: true,
    created_by: userId,
  };
}

/** Automation row for a new feed: Autopilot = gather, write and publish on its own. */
export function automationFromDraft(d: FeedSetupDraft, now = new Date()) {
  const drawPictures = d.pictures !== 'source' && !d.brand_or_fandom;
  return d.autopilot
    ? {
        automation_mode: 'holiday',
        is_active: true,
        auto_simplify_enabled: true,
        auto_illustrate_enabled: drawPictures,
        auto_illustrate_in_holiday: drawPictures,
        next_run_at: new Date(now.getTime() + 12 * 3600 * 1000).toISOString(),
      }
    : {
        automation_mode: 'auto_gather',
        is_active: true,
        auto_simplify_enabled: false,
        auto_illustrate_enabled: false,
        auto_illustrate_in_holiday: drawPictures,
        next_run_at: new Date(now.getTime() + 12 * 3600 * 1000).toISOString(),
      };
}

/**
 * Quick guess while typing: does this sentence describe a place (so "Include what's on"
 * starts on)? Single capitalised words or "in X"/"local" phrasing → place. The setup
 * suggestion's topic_type replaces this guess once it arrives.
 */
const NICHE_HINTS = /\b(pok[eé]mon|science|sciences|tech|football|cycling|cyclo|crypto|games?|gaming|ai|fashion|music|beer|wine|food|politics|health|cars?|motorsport|anime|film|books?)\b/i;
export function looksLikePlace(text: string): boolean {
  const t = text.trim();
  if (t.length < 2) return false;
  if (/\b(in|around|near|local|town|city|village|borough|county)\b/i.test(t)) return true;
  if (NICHE_HINTS.test(t)) return false;
  const words = t.split(/\s+/);
  return words.length <= 3 && words.every((w) => /^[A-ZÀ-Ý][\p{L}'-]*$/u.test(w));
}

export interface EventSourceSuggestion {
  url: string;
  name: string;
  kind: string;
  count: number;
  samples: { title: string; date: string }[];
  confidence_score: number;
}
