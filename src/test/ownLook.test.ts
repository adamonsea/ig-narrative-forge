import { describe, it, expect, vi } from 'vitest';
import { styleCardFor, usesOwnLook, ownWords, cardPromptLines, LOOKS, type StoredStyleCard } from '@/lib/styleCard';
import { storyArtistBrief, groupArtistBrief, groupArtPrompt, buildOwnLookPrompt, TRADEMARK_RULE, LETTERBOX_RULE, type StoryBrief } from '../../supabase/functions/_shared/artistBrief';
import { buildIllustrativePrompt, buildPhotographicPrompt, customStyleBrief, ownLookIdeaBrief, writeOwnLookIdea, plainIdea } from '../../supabase/functions/_shared/prompt-helpers';
import { pictureBrief, compositionRule } from '../../supabase/functions/_shared/pictureVariety';
import { colourSetRule, colourSetById } from '../../supabase/functions/_shared/illustrationColourSets';
import { referenceNotes, STYLE_REFERENCE_NOTE, SUBJECT_REFERENCE_NOTE } from '../../supabase/functions/_shared/style-references';
import { groupScene } from '../../supabase/functions/_shared/groupScene';

const card = (c: StoredStyleCard | null, style = 'editorial_illustrative') => styleCardFor({ illustration_style: style, picture_style_card: c });
const preset = LOOKS.illustrative;
const OWN = 'Bold cut-paper collage, one object on a flat colour field, lots of empty space.';
const HOUSE_WORDS = ['screen-print', 'white paper', '12 to 20', 'house style', 'COMPOSITION FOR THIS PICTURE', 'deep ink', 'foil'];
const none = (text: string) => { for (const w of HOUSE_WORDS) expect(text.toLowerCase()).not.toContain(w.toLowerCase()); };

describe('usesOwnLook', () => {
  it('unsaved card: no', () => expect(usesOwnLook(card(null))).toBe(false));
  it('saved but preset: no', () => expect(usesOwnLook(card({ look: 'illustrative', description: preset.description, avoid: preset.avoid }))).toBe(false));
  it('edited description with house examples still on: no (draws as today)', () =>
    expect(usesOwnLook(card({ look: 'illustrative', description: OWN, avoid: preset.avoid }))).toBe(false));
  it('own example pictures: yes, even with the preset wording', () =>
    expect(usesOwnLook(card({ look: 'illustrative', description: preset.description, avoid: preset.avoid, references: ['a'] }))).toBe(true));
  it('examples cleared and an own description: yes', () =>
    expect(usesOwnLook(card({ look: 'illustrative', description: OWN, avoid: '', references: [] }))).toBe(true));
  it('examples cleared and the preset wording: no', () =>
    expect(usesOwnLook(card({ look: 'illustrative', description: preset.description, avoid: preset.avoid, references: [] }))).toBe(false));
  it('satirical: never', () =>
    expect(usesOwnLook(card({ look: 'satirical', description: OWN, avoid: '', references: ['a'] }))).toBe(false));
  it('own examples that all fail to load count only with an own description', () => {
    expect(usesOwnLook(card({ look: 'illustrative', description: preset.description, avoid: preset.avoid, references: ['a'] }), 0)).toBe(false);
    expect(usesOwnLook(card({ look: 'illustrative', description: OWN, avoid: '', references: ['a'] }), 0)).toBe(true);
  });
  it('own words are null while the preset wording stands', () => {
    expect(ownWords(card({ look: 'icon', description: LOOKS.icon.description, avoid: 'Faces' }))).toEqual({ description: null, avoid: 'Faces' });
  });
});

const base: Omit<StoryBrief, 'card' | 'ownLook' | 'examples' | 'style'> = {
  tone: 'serious and somber', subject: 'Flood water up to car doors on a terraced street', title: 'Town floods again', colour: '#2B7EDC',
  colourSet: null, region: 'Eastbourne', location: 'Eastbourne Pier (Victorian pier with a domed pavilion)', variant: 'quick', brandSafe: false, satiricalPrompt: null, storyId: 'story-1',
};
/** The brief exactly as story-illustrator composed it before own look existed. */
function before(b: StoryBrief): string {
  const placeLine = b.location ? ` Location: ${b.location}.` : (b.region ? ` Set in ${b.region}.` : '');
  const custom = customStyleBrief(b.style, b.subject, b.title, placeLine, b.colour);
  let p = b.satiricalPrompt ?? custom ?? (b.style === 'editorial_photographic'
    ? buildPhotographicPrompt(b.tone, b.subject, b.title, b.colour, b.region, b.location)
    : buildIllustrativePrompt(b.tone, b.subject, b.title, b.colour, b.region, b.location, b.variant));
  if (!b.brandSafe && !b.satiricalPrompt) p += compositionRule(pictureBrief(b.storyId));
  if (b.colourSet && b.style !== 'editorial_photographic') p += colourSetRule(b.colourSet);
  p += cardPromptLines(b.card);
  return `${p} ${TRADEMARK_RULE}`;
}

describe('feeds not using their own look draw exactly as before', () => {
  const set = colourSetById('harbour-lime');
  const cases: Array<[string, StoredStyleCard | null, string, Partial<StoryBrief>]> = [
    ['no saved card, house style', null, 'editorial_illustrative', {}],
    ['house style with a colour set', null, 'editorial_illustrative', { colourSet: set }],
    ['edited description, house examples on', { look: 'illustrative', description: OWN, avoid: 'Faces' }, 'editorial_illustrative', { colourSet: set }],
    ['photographic', { look: 'photographic', description: LOOKS.photographic.description, avoid: LOOKS.photographic.avoid }, 'editorial_photographic', { colourSet: set }],
    ['icon, brand-safe, no place', { look: 'icon', description: 'Bold red objects', avoid: LOOKS.icon.avoid }, 'illustrated_icon', { brandSafe: true, location: null }],
    ['old anime style', null, 'anime', { location: null, region: undefined }],
    ['satirical joke', { look: 'satirical', description: OWN, avoid: '', references: ['a'] }, 'satirical', { satiricalPrompt: 'A cartoon of a council meeting.' }],
    ['examples cleared, preset wording', { look: 'illustrative', description: preset.description, avoid: preset.avoid, references: [] }, 'editorial_illustrative', {}],
  ];
  it.each(cases)('story: %s', (_n, stored, style, extra) => {
    const c = card(stored, style);
    const brief: StoryBrief = { ...base, ...extra, card: c, style, examples: 0, ownLook: usesOwnLook(c, 0) };
    expect(brief.ownLook).toBe(false);
    expect(storyArtistBrief(brief)).toBe(before(brief));
  });
  it.each(cases.slice(0, 4))('event group: %s', (_n, stored, style, extra) => {
    const c = card(stored, style);
    const scene = groupScene({ region: 'Eastbourne', name: 'Live music', tags: ['gigs'], venues: ['Congress Theatre'], landmarks: ['Congress Theatre'], descriptions: {} });
    const now = groupArtistBrief({ ownLook: usesOwnLook(c, 0), card: c, examples: 0, name: 'Live music', tags: ['gigs'], colour: '#2B7EDC', region: 'Eastbourne', colourSet: extra.colourSet ?? null, scene, subject: 'A band playing to a small crowd' });
    expect(now).toBe(groupArtPrompt('Live music', ['gigs'], c.style, '#2B7EDC', 'Eastbourne', extra.colourSet ?? null, scene, 'A band playing to a small crowd') + cardPromptLines(c));
    if (style === 'editorial_illustrative') expect(now).toContain('screen-print');
  });
  it('house reference notes are unchanged', () => {
    expect(referenceNotes(false, false)).toBe(STYLE_REFERENCE_NOTE);
    expect(referenceNotes(false, true)).toBe(STYLE_REFERENCE_NOTE + SUBJECT_REFERENCE_NOTE);
  });
});

describe('own look brief', () => {
  const own = card({ look: 'illustrative', description: OWN, avoid: 'Faces, crowds', references: ['a', 'b'] });
  const brief = (extra: Partial<StoryBrief> = {}, c = own, examples = 2): string =>
    storyArtistBrief({ ...base, subject: 'A single paper boat on a flooded kerb', location: null, card: c, style: c.style, examples, ownLook: usesOwnLook(c, examples), ...extra });

  it("leads with the owner's description, then the idea, and carries nothing from the house brief", () => {
    const p = brief();
    expect(p.indexOf(OWN)).toBeGreaterThan(-1);
    expect(p.indexOf(OWN)).toBeLessThan(p.indexOf('A single paper boat'));
    expect(p).toContain('Match the attached example pictures.');
    expect(p).toContain('AVOID: Faces, crowds');
    expect(p).toContain(TRADEMARK_RULE);
    expect(p).toContain('FULL BLEED');
    expect(p).toContain('#2B7EDC is the lead colour');
    expect(p).not.toContain('PLACE:');
    expect(p).not.toContain('Town floods again');
    none(p);
    none(referenceNotes(true, true));
    expect(referenceNotes(true, true)).not.toMatch(/flat shapes/i);
    expect(referenceNotes(true, false)).toMatch(/Never show the examples themselves/);
  });
  it('with no example pictures: the description alone sets the style', () => {
    const c = card({ look: 'illustrative', description: OWN, avoid: '', references: [] });
    const p = brief({}, c, 0);
    expect(p).toContain(`STYLE (this governs the whole picture): ${OWN}`);
    expect(p).not.toContain('attached');
    expect(p).not.toContain('AVOID:');
    none(p);
  });
  it('with example pictures and the preset wording: the examples alone set the style', () => {
    const c = card({ look: 'illustrative', description: preset.description, avoid: preset.avoid, references: ['a'] });
    const p = brief({}, c, 1);
    expect(p).toContain('STYLE (this governs the whole picture): Match the attached example pictures.');
    none(p);
  });
  it('with a colour set: only those colours, any may be the background', () => {
    const p = brief({ colourSet: colourSetById('harbour-lime') });
    expect(p).toContain('Use only these colours: #285A71, #CFDA5A, #FCE4C0. Any of them may fill the whole background.');
    expect(p).not.toContain('lead colour');
    none(p);
  });
  it('brand-safe: the abstract subject, no title, in the owner\'s look', () => {
    const p = brief({ brandSafe: true, title: 'An abstract cover picture', subject: 'an abstract, non-figurative arrangement of simple geometric shapes' });
    expect(p).toContain('PICTURE: an abstract, non-figurative arrangement');
    expect(p.indexOf(OWN)).toBeLessThan(p.indexOf('PICTURE:'));
    none(p);
  });
  it('with a verified place: named, in this style', () => {
    const p = brief({ location: 'Eastbourne Pier (Victorian pier with a domed pavilion)' });
    expect(p).toContain('PLACE: Eastbourne Pier (Victorian pier with a domed pavilion). Keep its real shape so it is recognisable, made in this style.');
    none(p);
  });
  it('a photographic look says it is a photograph and keeps natural colour', () => {
    const c = card({ look: 'photographic', description: 'Grainy night street photographs, one lit window.', avoid: '', references: ['a'] }, 'editorial_photographic');
    const p = brief({ colourSet: colourSetById('harbour-lime') }, c, 1);
    expect(p).toContain('The picture is a photograph.');
    expect(p).not.toContain('Use only these colours');
  });
  it('event groups: own look plus the letterbox rule, no house wording', () => {
    const scene = groupScene({ region: 'Eastbourne', name: 'Live music', tags: ['gigs'], venues: ['Congress Theatre'], landmarks: ['Congress Theatre'], descriptions: {} });
    const p = groupArtistBrief({ ownLook: true, card: own, examples: 2, name: 'Live music', tags: ['gigs'], colour: '#2B7EDC', region: 'Eastbourne', scene, subject: 'One guitar leaning on an amp' });
    expect(p.startsWith(`STYLE (this governs the whole picture): ${OWN}`)).toBe(true);
    expect(p).toContain('PICTURE: One guitar leaning on an amp');
    expect(p).toContain('PLACE: Congress Theatre in Eastbourne, only as a quiet background.');
    expect(p.endsWith(LETTERBOX_RULE)).toBe(true);
    none(p);
  });
  it('the builder needs nothing but the owner\'s words', () => {
    none(buildOwnLookPrompt({ description: OWN, avoid: null, examples: false, photographic: false, idea: 'x', colour: '#000000' }));
  });
});

describe('own look idea writer', () => {
  const slides = [{ content: 'A new studio tool lets designers test layouts faster.' }];
  const input = { description: OWN, avoid: 'Faces', tone: 'serious and somber', location: 'Eastbourne Pier', examples: ['data:image/webp;base64,AAAA'] };
  it('asks for one idea in this style, varied per story, and never the examples\' subjects', () => {
    const q = ownLookIdeaBrief(slides[0]!.content, 'Studio tool', input, true);
    expect(q).toContain(OWN);
    expect(q).toContain('20-40 words');
    expect(q).toContain('Never reuse the subjects of the example pictures.');
    expect(q).toContain('examples of the approach, not fixed content');
    expect(q).toContain('person at a screen');
    expect(q).toContain('restrained, respectful');
    expect(q).toContain('This feed avoids: Faces');
    expect(q).toContain('Eastbourne Pier');
    none(q);
  });
  const reply = (ok: boolean, text = 'A paper boat') => ({ ok, status: ok ? 200 : 400, json: async () => ({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) }) as unknown as Response;
  it('looks at the examples in low detail and meters the call', async () => {
    const fetcher = vi.fn(async () => reply(true));
    const meter = vi.fn();
    expect(await writeOwnLookIdea(slides, 'k', 'Studio tool', input, meter, fetcher as unknown as typeof fetch)).toBe('A paper boat');
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.model).toBe('gpt-5.4-mini');
    expect(body.messages[0].content[1]).toEqual({ type: 'image_url', image_url: { url: input.examples[0], detail: 'low' } });
    expect(meter).toHaveBeenCalledTimes(1);
  });
  it('retries once with words only, then falls back to the title', async () => {
    const calls: unknown[] = [];
    const fetcher = vi.fn(async (_u: unknown, init: RequestInit) => { calls.push(JSON.parse(String(init.body)).messages[0].content); return reply(calls.length > 1); });
    expect(await writeOwnLookIdea(slides, 'k', 'Studio tool', input, undefined, fetcher as unknown as typeof fetch)).toBe('A paper boat');
    expect(Array.isArray(calls[0])).toBe(true);
    expect(typeof calls[1]).toBe('string');
    const down = vi.fn(async () => reply(false));
    expect(await writeOwnLookIdea(slides, 'k', 'Studio tool', input, undefined, down as unknown as typeof fetch)).toBe(plainIdea('Studio tool'));
    expect(down).toHaveBeenCalledTimes(2);
  });
});
