// Artist briefs (Illustration module, pure): the full words sent to the picture model for a story
// picture and an event group picture. One chooser per kind: a feed using its own look
// (styleCard.ts `usesOwnLook`) gets a separate, complete brief led by the owner's style; every
// other feed gets the house brief, unchanged.
import { buildIllustrativePrompt, buildPhotographicPrompt, customStyleBrief, NO_FRAME_RULE, type IllustrativePromptVariant } from './prompt-helpers.ts'
import { pictureBrief, compositionRule } from './pictureVariety.ts'
import { colourSetRule, type ColourSet } from './illustrationColourSets.ts'
import { cardPromptLines, ownWords, type StyleCard } from './styleCard.ts'
import type { GroupScene } from './groupScene.ts'

/** Applies to every feed and every model: no franchise characters, mascots or logos. */
export const TRADEMARK_RULE = 'Never depict trademarked, copyrighted or franchise characters, creatures, mascots, logos, brand marks or product packaging; use only original, generic shapes.'

export interface OwnLookBrief {
  /** The owner's own description, or null when they left the preset wording. */
  description: string | null
  /** The owner's own avoid line, or null. */
  avoid: string | null
  /** The owner's example pictures are attached. */
  examples: boolean
  photographic: boolean
  /** The picture idea for this story. */
  idea: string
  /** The feed's picked colour. */
  colour: string
  colourSet?: ColourSet | null
  /** A verified place for this story, with its accurate description. */
  place?: string | null
}

/** The complete brief for a feed whose own examples and description set the look. Nothing from the house brief. */
export function buildOwnLookPrompt(b: OwnLookBrief): string {
  const style = [
    b.description,
    b.examples ? 'Match the attached example pictures.' : null,
    b.photographic ? 'The picture is a photograph.' : null,
  ].filter(Boolean).join(' ')
  // A photograph keeps natural colour; a fixed set would tint it.
  const colour = b.colourSet && !b.photographic
    ? `Use only these colours: ${b.colourSet.colours.join(', ')}. Any of them may fill the whole background. No colours from outside this set.`
    : `${b.colour} is the lead colour, with supporting colours in keeping with the style${b.examples ? ' and its examples' : ''}. Any of these colours may fill the whole background.`
  return [
    `STYLE (this governs the whole picture): ${style}`,
    `PICTURE: ${b.idea}`,
    `COLOUR: ${colour}`,
    b.place ? `PLACE: ${b.place}. Keep its real shape so it is recognisable, made in this style.` : null,
    b.avoid ? `AVOID: ${b.avoid}` : null,
    `RULES: Landscape, 3:2. ${NO_FRAME_RULE} The picture must read clearly at thumbnail size. No text, letters, numbers or captions anywhere. ${TRADEMARK_RULE}`,
    'Where the STYLE words above and a general habit of picture-making differ, the STYLE words win. The RULES always hold.',
  ].filter(Boolean).join('\n\n')
}

export interface StoryBrief {
  /** `usesOwnLook(card, usable examples)` for this picture. */
  ownLook: boolean
  card: StyleCard
  /** The owner's own example pictures that loaded for this picture. */
  examples: number
  /** The style value drawn with (after brand-safe and satirical changes). */
  style: string
  tone: string
  /** The scene (house) or the idea (own look). */
  subject: string
  title: string
  colour: string
  colourSet: ColourSet | null
  region?: string | undefined
  location: string | null
  variant: IllustrativePromptVariant
  brandSafe: boolean
  satiricalPrompt: string | null
  storyId: string
}

/** The artist's brief for a story picture. */
export function storyArtistBrief(b: StoryBrief): string {
  if (b.ownLook) {
    return buildOwnLookPrompt({
      ...ownWords(b.card), examples: b.examples > 0, photographic: b.card.look === 'photographic',
      idea: b.subject, colour: b.colour, colourSet: b.colourSet, place: b.location,
    })
  }
  const placeLine = b.location ? ` Location: ${b.location}.` : (b.region ? ` Set in ${b.region}.` : '')
  let p = b.satiricalPrompt ?? customStyleBrief(b.style, b.subject, b.title, placeLine, b.colour)
    ?? (b.style === 'editorial_photographic'
      ? buildPhotographicPrompt(b.tone, b.subject, b.title, b.colour, b.region, b.location)
      : buildIllustrativePrompt(b.tone, b.subject, b.title, b.colour, b.region, b.location, b.variant))
  if (!b.brandSafe && !b.satiricalPrompt) p += compositionRule(pictureBrief(b.storyId))
  if (b.colourSet && b.style !== 'editorial_photographic') p += colourSetRule(b.colourSet)
  // What the owner wrote on the style card; a card left at its look's own wording adds nothing.
  p += cardPromptLines(b.card)
  return `${p} ${TRADEMARK_RULE}`
}

/** The group card shows the picture as a wide letterbox band with date cards over its centre; compose for that, not a 3:2 story cover. */
export const LETTERBOX_RULE = '\n\nFORMAT (overrides any 3:2 composition above): this picture is shown as a WIDE LETTERBOX BAND, about 2.2:1. ' +
  'Only the middle horizontal band (roughly the central 60% of the height) is visible; the top and bottom fifths are cropped away. ' +
  'Compose for that band: keep every important shape inside the middle band (a background building may be cut off), with sky and ground as plain flat fill above and below. ' +
  'Small date cards sit over the centre, so keep the centre calm and open, with the main subject spread to the left and right thirds. ' +
  'A wide, low, panoramic arrangement, never a tall or close-cropped subject.'

/** Idea-writer direction for a group on an own-look feed: the same meaning as the house scene direction, without asking for a scene. */
export const EVENT_IDEA_DIRECTION = 'These are upcoming events that belong together as one group. Show what this kind of event is about and how it feels to be there. Not a poster, not a listing, not a building portrait. Name no real people.'

/** Prompt for a group picture: the group's theme, the feed's style, one colour, no text. */
export function groupArtPrompt(name: string, tags: string[], style: string | null, color: string | null, region?: string | null, set?: ColourSet | null, scene?: GroupScene | null, subject?: string | null): string {
  const theme = [name, ...tags.filter((t) => t.toLowerCase() !== name.toLowerCase())].slice(0, 4).join(', ')
  const what = subject ?? scene?.subject ?? `${theme}: people taking part, the moment that makes this kind of event`
  const ink = color ?? '#10B981'
  const title = `${name} events`
  // Same briefs as story pictures for every style; satirical has no story to joke about, so it uses the house brief as news does when no gag fits.
  const custom = style ? customStyleBrief(style, what, title, scene?.hint ? ` Location: ${scene.hint}.` : region ? ` Set in ${region}.` : '', ink) : null
  let p = custom ?? (style === 'editorial_photographic'
    ? buildPhotographicPrompt('uplifting', what, title, ink, region ?? undefined, scene?.hint ?? null)
    : buildIllustrativePrompt('uplifting', what, title, ink, region ?? undefined, scene?.hint ?? null, 'quick'))
  if (set && style !== 'editorial_photographic') p += colourSetRule(set)
  return `${p} ${TRADEMARK_RULE}${LETTERBOX_RULE}`
}

export interface GroupBrief {
  ownLook: boolean
  card: StyleCard
  examples: number
  name: string
  tags: string[]
  colour: string | null
  region?: string | null
  colourSet?: ColourSet | null
  scene?: GroupScene | null
  /** The scene (house) or idea (own look) written from the group's events, when there is one. */
  subject?: string | null
}

/** The artist's brief for an event group picture. */
export function groupArtistBrief(b: GroupBrief): string {
  if (b.ownLook) {
    const theme = [b.name, ...b.tags.filter((t) => t.toLowerCase() !== b.name.toLowerCase())].slice(0, 4).join(', ')
    const landmark = b.scene?.landmark ?? null
    return buildOwnLookPrompt({
      ...ownWords(b.card), examples: b.examples > 0, photographic: b.card.look === 'photographic',
      idea: b.subject ?? `What ${theme} events are about and how it feels to be there`,
      colour: b.colour ?? '#10B981', colourSet: b.colourSet ?? null,
      place: landmark ? `${landmark}${b.region ? ` in ${b.region}` : ''}, only as a quiet background` : null,
    }) + LETTERBOX_RULE
  }
  return groupArtPrompt(b.name, b.tags, b.card.style, b.colour, b.region, b.colourSet, b.scene, b.subject) + cardPromptLines(b.card)
}
