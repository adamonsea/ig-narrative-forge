/**
 * Context check for borderline place matches (source ingestion module).
 * Used only when a Lookout/national story names a place on the patch just once, late on.
 * One short yes/no question to a small model; null when the check could not run.
 */
import { llmFetch } from './llm-router.ts'
import { OPENING_CHARS } from './lookout.ts'

export const PLACE_CHECK_MODEL = 'google/gemini-3.1-flash-lite'

/** The opening plus the passage around the mention, so the check sees both. */
export function checkExcerpt(place: string, body: string): string {
  const text = body || ''
  const opening = text.slice(0, OPENING_CHARS * 2)
  const at = text.toLowerCase().indexOf(place.toLowerCase())
  if (at < 0 || at < opening.length) return opening
  return `${opening} … ${text.slice(Math.max(0, at - 300), at + 300)}`
}

export async function storyIsAboutPlace(place: string, title: string, body: string): Promise<boolean | null> {
  try {
    const res = await llmFetch({
      body: {
        model: PLACE_CHECK_MODEL,
        temperature: 0,
        max_tokens: 20,
        messages: [
          { role: 'system', content: 'Answer only "yes" or "no".' },
          { role: 'user', content: `Is this news story about, set in, or directly affecting ${place} (its people, places or services)? A passing mention, such as a past record set there or a link to another story, does not count.\n\nHeadline: ${title}\n\n${checkExcerpt(place, body)}` },
        ],
      },
    }, { gatewayOnly: true, context: 'place-check' })
    if (!res.ok) return null
    const data = await res.json()
    const answer = String(data?.choices?.[0]?.message?.content ?? '').trim().toLowerCase()
    if (answer.startsWith('yes')) return true
    if (answer.startsWith('no')) return false
    return null
  } catch {
    return null
  }
}
