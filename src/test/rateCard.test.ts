import { describe, it, expect } from 'vitest';
import { rateCard, marginAt, creditsFor, pictureCredits, ANIMATION_CREDITS, TARGET_MARGIN, OWNER_SET, tierForModel, referenceWidth } from '@/lib/rateCard';

describe('rate card', () => {
  it('prices every picture and animation at a 50% margin or better after the payment fee', () => {
    for (const row of rateCard().filter((r) => !r.ownerSet)) {
      expect(marginAt(row.credits, row.costUsd), row.key).toBeGreaterThanOrEqual(TARGET_MARGIN);
    }
  });
  it('charges no more than the margin needs', () => {
    for (const row of rateCard().filter((r) => !r.ownerSet && r.credits > 1)) {
      expect(marginAt(row.credits - 1, row.costUsd), row.key).toBeLessThan(TARGET_MARGIN);
    }
  });
  it('lists the only hand-set price: high quality animation at 100 credits', () => {
    expect(Object.keys(OWNER_SET)).toEqual(['animation.standard']);
    expect(ANIMATION_CREDITS.standard).toBe(100);
  });
  it('a Standard picture costs 1 credit, or 3 with reference pictures', () => {
    expect(pictureCredits({ tier: 'standard', references: false })).toBe(1);
    expect(pictureCredits({ tier: 'standard', references: true })).toBe(3);
  });
  it('a picture with reference pictures never sells below cost', () => {
    for (const row of rateCard()) expect(marginAt(row.credits, row.costUsd), row.key).toBeGreaterThan(0);
  });
  it('rounds up to whole credits and never below one', () => {
    expect(creditsFor(0.0001)).toBe(1);
    expect(creditsFor(0.0096)).toBe(1);
    expect(creditsFor(0.0097)).toBe(2);
    expect(pictureCredits({ tier: 'premium', references: false })).toBe(19);
    expect(pictureCredits({ tier: 'premium', references: true })).toBe(20);
    expect(pictureCredits({ tier: 'standard', references: false, satirical: true })).toBe(5);
    expect(ANIMATION_CREDITS.fast).toBe(9);
  });
  it('offers two tiers; the old middle tier draws as Standard', () => {
    expect(tierForModel('gpt-image-2-low')).toBe('standard');
    expect(tierForModel('gpt-image-2-medium')).toBe('standard');
    expect(tierForModel('gpt-image-2-high')).toBe('premium');
    expect(tierForModel('flux-dev')).toBeNull();
  });
});

 describe('live reference-size pricing', () => {
  it('on sends 768px examples and off sends full-size examples', () => {
    expect(referenceWidth(true)).toBe(768);
    expect(referenceWidth(false)).toBeUndefined();
  });
  it('the with-examples price follows the size used by the next picture', () => {
    expect(pictureCredits({ tier: 'standard', references: true, smallerReferences: true })).toBe(3);
    expect(pictureCredits({ tier: 'standard', references: true, smallerReferences: false })).toBe(4);
    expect(pictureCredits({ tier: 'premium', references: true, smallerReferences: false })).toBe(21);
    for (const smaller of [true, false]) {
      const rows = rateCard(smaller);
      for (const r of rows.filter((r) => !r.ownerSet)) expect(marginAt(r.credits, r.costUsd)).toBeGreaterThanOrEqual(TARGET_MARGIN);
      expect(rows.find((r) => r.key === 'picture.standard.refs')?.credits).toBe(pictureCredits({ tier: 'standard', references: true, smallerReferences: smaller }));
    }
  });
  it('switching size does not change pictures without examples or animation prices', () => {
    expect(rateCard(false).filter((r) => !r.key.endsWith('.refs'))).toEqual(rateCard(true).filter((r) => !r.key.endsWith('.refs')));
  });
 });
