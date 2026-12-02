import { describe, it, expect } from 'vitest';
import { storyLengthRules, withinStoryLength, adaptiveCardLimits, updateAdaptiveCardLimits } from '@/lib/storyLength';
describe('Feed story lengths', () => {
  it('Snapshot is a headline and one summary slide', () => {
    expect(storyLengthRules('snapshot')).toMatchObject({ slides: 2, bodyWords: 45 });
  });
  it('unknown feed lengths fall back to the five-slide default', () => {
    expect(storyLengthRules('nonsense').slides).toBe(5);
  });
  it('Brief is a headline and two takeaways, at most 80 body words', () => {
    expect(storyLengthRules('brief')).toMatchObject({ slides: 3, bodyWords: 40 });
  });
  it('Standard is a headline and four body slides, at most 148 body words', () => {
    expect(storyLengthRules('standard')).toMatchObject({ slides: 5, bodyWords: 37 });
  });
  it('In-depth is a headline and six body slides, at most 240 body words', () => {
    expect(storyLengthRules('indepth')).toMatchObject({ slides: 7, bodyWords: 40 });
  });
  it('retains extended control for owners of their own content', () => {
    expect(storyLengthRules('extensive').slides).toBe(12);
    expect(storyLengthRules('brief', 'extensive').slides).toBe(12);
  });
  it('per-story choices take precedence over feed defaults', () => {
    expect(storyLengthRules('brief', 'tabloid').slides).toBe(6);
    expect(storyLengthRules('indepth', 'short').slides).toBe(4);
    expect(storyLengthRules('standard', 'indepth').slides).toBe(8);
  });
  it('feed choice inherits the current saved setting', () => {
    expect(storyLengthRules('brief', 'feed').slides).toBe(3);
    expect(storyLengthRules('indepth', 'feed').slides).toBe(7);
  });
  it('does not expand snippets beyond three slides', () => {
    expect(storyLengthRules('extensive', 'extensive', true).slides).toBe(3);
    expect(storyLengthRules('brief', 'feed', true).slides).toBe(3);
  });
  it('rejects overlong body text without chopping the source', () => {
    expect(withinStoryLength([{content:'Headline'}, {content:'word '.repeat(41)}],3,40)).toBe(false);
    expect(withinStoryLength([{content:'Headline'}, {content:'word '.repeat(40)}],3,40)).toBe(true);
    expect(withinStoryLength(Array.from({length:4},()=>({content:'A fact.'})),3,40)).toBe(false);
  });
  it('Adaptive picks Snapshot for short reporting', () => {
    expect(storyLengthRules('adaptive', null, false, { wordCount: 200, relevance: 90, quality: 90 }).slides).toBe(2);
  });
  it('Adaptive picks Rich for long, relevant, well-reported stories', () => {
    expect(storyLengthRules('adaptive', null, false, { wordCount: 800, relevance: 80, quality: 75 }).slides).toBe(5);
  });
  it('Adaptive picks Brief for everyday reporting', () => {
    expect(storyLengthRules('adaptive', null, false, { wordCount: 400, relevance: 90, quality: 90 }).slides).toBe(3);
    expect(storyLengthRules('adaptive', null, false, { wordCount: 800, relevance: 40, quality: 90 }).slides).toBe(3);
  });
  it('Adaptive still respects a manual Desk length', () => {
    expect(storyLengthRules('adaptive', 'short', false, { wordCount: 800, relevance: 90, quality: 90 }).slides).toBe(4);
  });
});

describe('Adaptive news-summary card bounds', () => {
  const short = { wordCount: 200, relevance: 90, quality: 90 };
  const long = { wordCount: 800, relevance: 90, quality: 90 };
  it('keeps existing Adaptive defaults at two to five cards', () => {
    expect(adaptiveCardLimits()).toEqual({ minCards: 2, maxCards: 5 });
    expect(storyLengthRules('adaptive', 'feed', false, short).slides).toBe(2);
    expect(storyLengthRules('adaptive', 'feed', false, long).slides).toBe(5);
  });
  it('raises the normal short-story target to the saved minimum', () => {
    expect(storyLengthRules('adaptive', 'feed', false, short, { minCards: 3, maxCards: 5 }).slides).toBe(3);
  });
  it('caps a rich-story target at the saved maximum', () => {
    expect(storyLengthRules('adaptive', 'feed', false, long, { minCards: 2, maxCards: 4 }).slides).toBe(4);
  });
  it('allows a single chosen card count', () => {
    expect(storyLengthRules('adaptive', 'feed', false, long, { minCards: 4, maxCards: 4 }).slides).toBe(4);
  });
  it('keeps explicit per-story lengths outside Adaptive bounds', () => {
    expect(storyLengthRules('adaptive', 'extensive', false, long, { minCards: 2, maxCards: 3 }).slides).toBe(12);
  });
  it('does not apply Adaptive bounds to other writing modes', () => {
    expect(storyLengthRules('indepth', 'feed', false, short, { minCards: 2, maxCards: 3 }).slides).toBe(7);
  });
  it('keeps the existing snippet safety cap even with a higher minimum', () => {
    expect(storyLengthRules('adaptive', 'feed', true, short, { minCards: 7, maxCards: 12 }).slides).toBe(3);
  });
  it('bounds numeric input at two to twelve cards', () => {
    expect(adaptiveCardLimits(-2, 99)).toEqual({ minCards: 2, maxCards: 12 });
    expect(adaptiveCardLimits(Number.NaN, null)).toEqual({ minCards: 2, maxCards: 5 });
  });
  it('moves the maximum along when minimum crosses it', () => {
    expect(updateAdaptiveCardLimits({ minCards: 2, maxCards: 5 }, 'minCards', 7)).toEqual({ minCards: 7, maxCards: 7 });
  });
  it('moves the minimum along when maximum crosses it', () => {
    expect(updateAdaptiveCardLimits({ minCards: 4, maxCards: 7 }, 'maxCards', 3)).toEqual({ minCards: 3, maxCards: 3 });
  });
});

import { STORY_LENGTH_TOLERANCE as TOL, withinStoryLength as within } from '../../supabase/functions/_shared/storyLength';
describe('story length tolerance', () => {
  const slides = (n: number) => [{ content: 'Headline' }, { content: Array(n).fill('w').join(' ') }];
  it('keeps a slide a few words over the Rich limit', () => { expect(within(slides(40), 5, 37 + TOL)).toBe(true); });
  it('refuses a slide far over the limit', () => { expect(within(slides(60), 5, 37 + TOL)).toBe(false); });
});
