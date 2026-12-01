import { describe, expect, it } from 'vitest'
import { groupScene, pickGroupLandmark } from '../../supabase/functions/_shared/groupScene'

const base = { region: 'Eastbourne', name: 'Theatre', tags: ['theatre'], venues: [] as string[],
  landmarks: ['Eastbourne Pier', 'Devonshire Park Theatre', 'Bandstand'],
  descriptions: { Bandstand: 'copper dome on the seafront', 'Devonshire Park Theatre': 'Victorian theatre front' } as Record<string, string> }

describe('group picture setting', () => {
  it('picks the landmark the group events take place at', () => {
    expect(pickGroupLandmark({ ...base, name: 'Live music', tags: ['music'], venues: ['The Bandstand, Grand Parade', 'Bandstand'] })).toBe('Bandstand')
  })
  it('falls back to theme words in the landmark', () => {
    expect(pickGroupLandmark(base)).toBe('Devonshire Park Theatre')
  })
  it('no match stays in the local area with no landmark', () => {
    const s = groupScene({ ...base, name: 'Comedy', tags: ['comedy'] })
    expect(s.landmark).toBeNull()
    expect(s.subject).toContain('Eastbourne')
  })
  it('keeps the landmark as background only, without its detailed description', () => {
    expect(groupScene({ ...base, venues: ['Devonshire Park Theatre'] }).hint).not.toContain('Victorian theatre front')
  })
})

import { libraryMatches } from '../../supabase/functions/_shared/groupScene'
describe('library pictures for a group', () => {
  const rows = [
    { id: 'a', title: 'New exhibition opens at Towner Art Gallery', cover_illustration_url: 'u1' },
    { id: 'b', title: 'Council tax rises', cover_illustration_url: 'u2' },
    { id: 'c', title: 'Local artists show work', cover_illustration_url: 'u3' },
    { id: 'd', title: 'Art fair returns', cover_illustration_url: null },
  ]
  it('offers only fitting pictures, venue first', () => {
    expect(libraryMatches('Art exhibition', ['art'], 'Towner Art Gallery', rows).map((p) => p.storyId)).toEqual(['a'])
  })
  it('nothing fits, nothing offered', () => {
    expect(libraryMatches('Comedy', ['comedy'], null, rows)).toEqual([])
  })
})
