import { assert, assertEquals } from 'https://deno.land/std@0.192.0/testing/asserts.ts'
import { groupArtCredits, groupArtPrompt, groupStoryText } from '../../story-illustrator/groupArt.ts'

Deno.test('group pictures cost the same as a Standard news picture: 1 credit, 3 with reference pictures', () => {
  assertEquals(groupArtCredits(false), 1)
  assertEquals(groupArtCredits(true), 3)
})

Deno.test('group pictures use the news screen-print brief with the event scene as subject', () => {
  const p = groupArtPrompt('Art exhibition', ['art'], 'editorial_illustrative', '#10B981', 'Eastbourne', null, null, 'Visitors studying large canvases in a bright gallery')
  assert(p.startsWith('SIMPLE SCREEN-PRINT ILLUSTRATION'))
  assert(p.includes('Subject: Visitors studying large canvases'))
  assert(p.includes('WIDE LETTERBOX BAND'))
  assert(!p.includes('deep-ink outlines'))
})

Deno.test('the scene writer reads the group events', () => {
  const s = groupStoryText('Christmas', [{ title: 'Carols on the pier', description: 'Sing along' }])
  assertEquals(s[1]?.content, 'Carols on the pier: Sing along')
})

Deno.test('other picture styles get the same brief as their news pictures', () => {
  const p = groupArtPrompt('Live music', ['music'], 'cartoon', '#10B981', null, null, null, 'A band playing to a small crowd')
  assert(p.startsWith('Original editorial cartoon illustrating: A band playing to a small crowd'))
})
