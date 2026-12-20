import { describe, it, expect } from 'vitest';
import { styleCardFor, cleanCard, cardHasReferences, cardReferenceUrls, cardPromptLines, sizedReferenceUrl, LOOKS, referenceFolder } from '@/lib/styleCard';

const BASE = 'https://x.supabase.co';
const HOUSE = ['https://x.supabase.co/storage/v1/object/public/visuals/a.webp', 'https://x.supabase.co/storage/v1/object/public/visuals/b.webp'];
const own = (feed: string, name: string) => `${BASE}/storage/v1/object/public/visuals/${referenceFolder(feed)}${name}`;

describe('style card', () => {
  it('a feed with no saved card keeps its old style, the house covers and an unchanged brief', () => {
    const card = styleCardFor({ illustration_style: 'editorial_illustrative', picture_style_card: null });
    expect(card).toMatchObject({ look: 'illustrative', style: 'editorial_illustrative', saved: false, houseReferences: true });
    expect(cardReferenceUrls(card, 'f1', BASE, HOUSE)).toEqual(HOUSE);
    expect(cardPromptLines(card)).toBe('');
  });
  it('photographic and icon feeds send no reference pictures until the owner adds some', () => {
    for (const style of ['editorial_photographic', 'illustrated_icon']) {
      const card = styleCardFor({ illustration_style: style });
      expect(cardHasReferences(card)).toBe(false);
      expect(cardReferenceUrls(card, 'f1', BASE, HOUSE)).toEqual([]);
    }
  });
  it('an old style outside the four looks still draws with that style', () => {
    expect(styleCardFor({ illustration_style: 'anime' })).toMatchObject({ look: null, style: 'anime', houseReferences: false });
  });
  it('a saved card sets the style and adds only what the owner changed', () => {
    const same = styleCardFor({ picture_style_card: { look: 'icon', description: LOOKS.icon.description, avoid: LOOKS.icon.avoid } });
    expect(same.style).toBe('illustrated_icon');
    expect(cardPromptLines(same)).toBe('');
    const edited = styleCardFor({ picture_style_card: { look: 'icon', description: 'Bold red objects', avoid: 'Faces' } });
    expect(cardPromptLines(edited)).toContain('Bold red objects');
    expect(cardPromptLines(edited)).toContain('AVOID: Faces');
  });
  it("uses only references from the feed's own folder, three at most", () => {
    const mixed = styleCardFor({ picture_style_card: { look: 'illustrative', description: '', avoid: '', references: [own('f1', '1.webp'), own('f2', 'other-feed.webp'), 'https://evil.example/x.png'] } });
    expect(cardReferenceUrls(mixed, 'f1', BASE, HOUSE)).toEqual([own('f1', '1.webp')]);
    expect(mixed.houseReferences).toBe(false);
    const many = styleCardFor({ picture_style_card: { look: 'illustrative', description: '', avoid: '', references: ['1', '2', '3', '4'].map((n) => own('f1', `${n}.webp`)) } });
    expect(cardReferenceUrls(many, 'f1', BASE, HOUSE)).toHaveLength(3);
  });
  it('an owner who removes every reference sends none', () => {
    const card = styleCardFor({ picture_style_card: { look: 'illustrative', description: '', avoid: '', references: [] } });
    expect(cardHasReferences(card)).toBe(false);
  });
  it('rejects a card without a known look and trims long text', () => {
    expect(cleanCard({ look: 'neon' })).toBeNull();
    expect(cleanCard({ look: 'icon', description: 'x'.repeat(900), avoid: 1 })).toMatchObject({ description: 'x'.repeat(400), avoid: '' });
  });
  it('asks storage for a smaller copy of our own pictures only', () => {
    expect(sizedReferenceUrl(HOUSE[0]!, 768)).toBe('https://x.supabase.co/storage/v1/render/image/public/visuals/a.webp?width=768&resize=contain');
    expect(sizedReferenceUrl('https://other.example/a.png', 768)).toBe('https://other.example/a.png');
  });
});
