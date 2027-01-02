import { describe, expect, it } from 'vitest';
import {
  draftFromSuggestion, expertiseFor, feedIsPublic, findingDescription, playbackLine, seeFeedPath,
  siteFromText, storiesLine, topicInsertFromDraft, typedSource, withTypedSites, type Audience,
} from '@/lib/feedSetup';
import { rankSetupSources } from '@/lib/feedSetup/prepareFeed';

const suggestion = {
  name: 'Jazz in Brighton', topic_type: 'keyword' as 'keyword' | 'regional', region: null, description: 'Jazz news.',
  keywords: ['jazz'], negative_keywords: [], colour: '#2563EB', illustration_style: 'editorial_illustrative',
  welcome: 'Jazz, every day.', brand_or_fandom: false, family_safe: false,
};
const insert = (audience?: Audience) => {
  const d = draftFromSuggestion(suggestion);
  if (audience) d.audience = audience;
  return topicInsertFromDraft(d, 'jazz', 'u');
};

describe('who it is for', () => {
  it('maps each answer to a reading level, and no answer stays beginner', () => {
    expect(insert('customers').audience_expertise).toBe('beginner');
    expect(insert('community').audience_expertise).toBe('beginner');
    expect(insert('team').audience_expertise).toBe('intermediate');
    expect(insert().audience_expertise).toBe('beginner');
    expect(expertiseFor()).toBe('beginner');
  });
  it('leaves every other column of a new feed as it was', () => {
    const { audience_expertise: _a, ...team } = insert('team');
    const { audience_expertise: _b, ...none } = insert();
    expect(team).toEqual(none);
    expect(insert().is_public).toBe(true);
  });
  it('adds one plain sentence to the description used for finding, only when it fits', () => {
    expect(findingDescription({ description: 'Jazz news.' })).toBe('Jazz news.');
    expect(findingDescription({ description: 'Jazz news.', audience: 'team' })).toBe('Jazz news. For an internal team.');
    expect(findingDescription({ description: 'Jazz news.', audience: 'customers' })).toBe('Jazz news. For customers.');
    expect(findingDescription({ description: 'Jazz news.', audience: 'community' })).toBe('Jazz news. For a community.');
    const long = 'x'.repeat(195);
    expect(findingDescription({ description: long, audience: 'team' })).toBe(long);
    expect(findingDescription({ description: 'y'.repeat(150), audience: 'team' }).length).toBeLessThanOrEqual(200);
  });
});

describe('playback line', () => {
  it('counts real sources, with and without an audience', () => {
    expect(playbackLine(0)).toBe('No sources yet.');
    expect(playbackLine(0, 'team')).toBe('No sources yet.');
    expect(playbackLine(1)).toBe('1 source. One feed.');
    expect(playbackLine(1, 'customers')).toBe('1 source. One feed for your customers.');
    expect(playbackLine(14)).toBe('14 sources. One feed.');
    expect(playbackLine(14, 'team')).toBe('14 sources. One feed for your team.');
    expect(playbackLine(14, 'community')).toBe('14 sources. One feed for your community.');
  });
});

describe('sites they already read', () => {
  const found = (url: string, confidence_score = 90) => ({ url, source_name: url, type: 'News', confidence_score, rationale: 'Suggested' });
  const typed = (text: string) => typedSource(siteFromText(text)!);

  it('reads a typed website and refuses anything else', () => {
    expect(siteFromText('www.Example.com')).toEqual({ url: 'https://www.example.com/', host: 'example.com' });
    expect(siteFromText('not a site')).toBeNull();
    expect(siteFromText('   ')).toBeNull();
    expect(typed('example.com').rationale).toBe('Added by you');
  });
  it('keeps typed sites first and chosen, and drops a suggestion for the same site', () => {
    const ranked = rankSetupSources([
      found('https://a.com/'), found('https://b.com/'), found('https://c.com/'), found('https://d.com/'),
      found('https://e.com/'), found('https://f.com/', 50), found('https://www.mine.org/news/feed'),
    ]);
    const { list, picked } = withTypedSites([typed('mine.org'), typed('weak.net')], ranked);
    expect(list.slice(0, 2).map((s) => s.url)).toEqual(['https://mine.org/', 'https://weak.net/']);
    expect(list.filter((s) => s.url.includes('mine.org'))).toHaveLength(1);
    expect(picked.has('https://mine.org/')).toBe(true);
    expect(picked.has('https://weak.net/')).toBe(true);
    expect(list).toHaveLength(8);
    for (const url of ranked.picked) if (!url.includes('mine.org')) expect(picked.has(url)).toBe(true);
  });
  it('survives a search that finds nothing or fails', () => {
    const { list, picked } = withTypedSites([typed('mine.org')], { list: [], picked: new Set() });
    expect(list.map((s) => s.url)).toEqual(['https://mine.org/']);
    expect([...picked]).toEqual(['https://mine.org/']);
  });
  it('changes nothing when no site was typed', () => {
    const ranked = rankSetupSources([found('https://a.com/'), found('https://b.com/')]);
    const out = withTypedSites([], ranked);
    expect(out.list).toEqual(ranked.list);
    expect([...out.picked]).toEqual([...ranked.picked]);
  });
});

describe('private demo', () => {
  it('only an admin with the switch on builds privately', () => {
    expect(feedIsPublic(true, true)).toBe(false);
    expect(feedIsPublic(true, false)).toBe(true);
    expect(feedIsPublic(false, true)).toBe(true);
    expect(feedIsPublic(false, false)).toBe(true);
  });
  it('opens the demo page for a private feed and the public feed otherwise', () => {
    expect(seeFeedPath('jazz', true)).toBe('/studio/preview/jazz');
    expect(seeFeedPath('jazz', false)).toBe('/@jazz');
  });
});

describe('build result', () => {
  it('reports real counts and never calls a quiet source broken', () => {
    expect(storiesLine(4, 6)).toBe('Stories from 4 of 6 sources so far. Quiet ones are checked again.');
    expect(storiesLine(6, 6)).toBe('Stories from 6 of 6 sources so far.');
    expect(storiesLine(0, 1)).toBe('Stories from 0 of 1 source so far. Quiet ones are checked again.');
    expect(storiesLine(0, 0)).toBeNull();
  });
});
