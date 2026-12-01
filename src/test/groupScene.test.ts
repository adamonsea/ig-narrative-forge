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
  it('passes the saved description as the place hint', () => {
    expect(groupScene({ ...base, venues: ['Devonshire Park Theatre'] }).hint).toContain('Victorian theatre front')
  })
})
