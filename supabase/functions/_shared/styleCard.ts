/**
 * Style card (pure, shared with the app via src/lib/styleCard.ts): the one description of how a
 * feed's pictures look. Every picture for the feed reads it. A feed with no saved card gets one
 * derived from its old style choice, so nothing changes until the owner edits it.
 */

export type StartingLook = 'illustrative' | 'photographic' | 'icon' | 'satirical';
export const STARTING_LOOKS: StartingLook[] = ['illustrative', 'photographic', 'icon', 'satirical'];

export const MAX_REFERENCES = 3;
export const MAX_DESCRIPTION = 400;
export const MAX_AVOID = 200;

export interface LookPreset {
  label: string;
  /** The existing style value this look draws with. */
  style: string;
  description: string;
  avoid: string;
  /** The house reference covers apply until the owner chooses their own. */
  houseReferences: boolean;
}

export const LOOKS: Record<StartingLook, LookPreset> = {
  illustrative: {
    label: 'Illustrative', style: 'editorial_illustrative', houseReferences: true,
    description: 'Flat screen-print shapes in two or three inks on white paper. Simple figures, no outlines, a little print grain.',
    avoid: 'Gradients, shading, fine detail, text.',
  },
  photographic: {
    label: 'Photographic', style: 'editorial_photographic', houseReferences: false,
    description: 'Documentary photograph in natural light. Real places, ordinary moments.',
    avoid: 'Posed portraits, studio lighting, text.',
  },
  icon: {
    label: 'Icon', style: 'illustrated_icon', houseReferences: false,
    description: 'Clean line drawing with one accent colour on white. Simple, friendly shapes.',
    avoid: 'Shading, crowded scenes, text.',
  },
  satirical: {
    label: 'Satirical', style: 'satirical', houseReferences: false,
    description: 'An ink and watercolour cartoon. One joke, one scene, aimed at institutions.',
    avoid: 'Real people, cruelty, captions.',
  },
};

/** What is saved on the feed. `references` absent = the look's own default. */
export interface StoredStyleCard {
  look: StartingLook;
  description: string;
  avoid: string;
  references?: string[] | undefined;
}

export interface StyleCard {
  look: StartingLook | null;
  /** The style value pictures are drawn with. */
  style: string;
  description: string;
  avoid: string;
  /** The owner's own reference pictures, when chosen. */
  references: string[] | null;
  /** House covers are attached (illustrative look with no references of the owner's own). */
  houseReferences: boolean;
  /** The owner has saved a card. */
  saved: boolean;
}

export function lookForStyle(style: string | null | undefined): StartingLook | null {
  return STARTING_LOOKS.find((l) => LOOKS[l].style === style) ?? null;
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** A stored card from untrusted input, or null when it has no usable look. */
export function cleanCard(input: unknown): StoredStyleCard | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const look = STARTING_LOOKS.find((l) => l === raw['look']);
  if (!look) return null;
  const card: StoredStyleCard = { look, description: text(raw['description'], MAX_DESCRIPTION), avoid: text(raw['avoid'], MAX_AVOID) };
  if (Array.isArray(raw['references'])) {
    card.references = [...new Set(raw['references'].filter((r): r is string => typeof r === 'string' && r.length > 0 && r.length < 500))].slice(0, MAX_REFERENCES);
  }
  return card;
}

/** The card a feed draws with: its saved card, or one derived from its old style choice. */
export function styleCardFor(feed: { illustration_style?: string | null; picture_style_card?: unknown }): StyleCard {
  const stored = cleanCard(feed.picture_style_card);
  if (stored) {
    const preset = LOOKS[stored.look];
    const own = stored.references ?? null;
    return {
      look: stored.look, style: preset.style, description: stored.description, avoid: stored.avoid,
      references: own, houseReferences: own === null && preset.houseReferences, saved: true,
    };
  }
  const style = feed.illustration_style || LOOKS.illustrative.style;
  const look = lookForStyle(style);
  const preset = look ? LOOKS[look] : null;
  return {
    look, style, description: preset?.description ?? '', avoid: preset?.avoid ?? '',
    references: null, houseReferences: preset?.houseReferences ?? false, saved: false,
  };
}

/** True when this card sends reference pictures with each picture (which sets the price). */
export function cardHasReferences(card: StyleCard): boolean {
  return card.houseReferences || (card.references?.length ?? 0) > 0;
}

/** The owner's own description and avoid line: null where the card still has its look's preset wording. */
export function ownWords(card: StyleCard): { description: string | null; avoid: string | null } {
  const preset = card.look ? LOOKS[card.look] : null;
  return {
    description: card.saved && card.description && card.description !== preset?.description ? card.description : null,
    avoid: card.saved && card.avoid && card.avoid !== preset?.avoid ? card.avoid : null,
  };
}

/**
 * True when the owner's own example pictures and description set the look and the house style
 * steps out completely: a saved, non-satirical card whose owner chose their own examples, with at
 * least one usable example picture, or none left and a description of their own.
 * `usable` is how many of the owner's examples can actually be sent (the illustrator passes what loaded).
 */
export function usesOwnLook(card: StyleCard, usable: number = card.references?.length ?? 0): boolean {
  if (!card.saved || card.look === null || card.look === 'satirical' || card.references === null) return false;
  return usable > 0 || ownWords(card).description !== null;
}

/** Where a feed's own reference pictures live in storage. */
export function referenceFolder(feedId: string): string {
  return `style-references/${feedId}/`;
}

/**
 * The reference pictures to send, as links. An owner's reference only counts when it sits in
 * that feed's own folder in our storage, so a saved card can never point the artist elsewhere.
 */
export function cardReferenceUrls(card: StyleCard, feedId: string, storageBase: string, houseUrls: string[]): string[] {
  if (card.references) {
    const prefix = `${storageBase.replace(/\/$/, '')}/storage/v1/object/public/visuals/${referenceFolder(feedId)}`;
    return card.references.filter((u) => u.startsWith(prefix) && !u.includes('..')).slice(0, MAX_REFERENCES);
  }
  return card.houseReferences ? houseUrls.slice(0, 2) : [];
}

export { sizedImageUrl as sizedReferenceUrl } from './sizedImage.ts';

/**
 * Lines added to the artist's brief from the card. A card left at its look's own wording adds
 * nothing, so an unedited feed draws exactly as before.
 */
export function cardPromptLines(card: StyleCard): string {
  const preset = card.look ? LOOKS[card.look] : null;
  const lines: string[] = [];
  if (card.saved && card.description && card.description !== preset?.description) {
    lines.push(`FEED STYLE (this feed's own look; where it differs from the style above, follow this): ${card.description}`);
  }
  if (card.saved && card.avoid && card.avoid !== preset?.avoid) lines.push(`AVOID: ${card.avoid}`);
  return lines.length ? `\n\n${lines.join('\n')}` : '';
}
