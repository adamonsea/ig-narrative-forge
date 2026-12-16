import { describe, expect, it } from 'vitest';
import { linkArrivalFrom } from '@/lib/linkArrival';

describe('tracked link tag from an address', () => {
  it('reads the printed beer mat address', () => {
    expect(linkArrivalFrom('/feed/eastbourne', '?ref=beermat')).toEqual({ feed: 'eastbourne', tag: 'beermat' });
  });
  it('reads the same tag through the handle and on a story page', () => {
    expect(linkArrivalFrom('/@eastbourne', '?ref=beermat')).toEqual({ feed: 'eastbourne', tag: 'beermat' });
    expect(linkArrivalFrom('/@eastbourne/story/abc', '?x=1&ref=BeerMat')).toEqual({ feed: 'eastbourne', tag: 'beermat' });
  });
  it('gives nothing when there is no tag', () => {
    expect(linkArrivalFrom('/@eastbourne', '')).toBeNull();
    expect(linkArrivalFrom('/@eastbourne', '?ref=')).toBeNull();
  });
  it('gives nothing away from a feed', () => {
    expect(linkArrivalFrom('/', '?ref=beermat')).toBeNull();
    expect(linkArrivalFrom('/pricing', '?ref=beermat')).toBeNull();
  });
  it('refuses tags that could not be registered', () => {
    expect(linkArrivalFrom('/@eastbourne', '?ref=beer%20mat')).toBeNull();
    expect(linkArrivalFrom('/@eastbourne', '?ref=' + 'a'.repeat(41))).toBeNull();
    expect(linkArrivalFrom('/@eastbourne', '?ref=%3Cscript%3E')).toBeNull();
  });
});
