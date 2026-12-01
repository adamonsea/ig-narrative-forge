// Illustration module: picks where an event group's picture is set, from the feed's own
// saved landmarks and the venues of the group's upcoming events. Pure; no Deno imports.

export interface GroupSceneInput {
  region: string | null
  name: string
  tags: string[]
  venues: string[] // locations of the group's upcoming events
  landmarks: string[]
  descriptions: Record<string, string>
}

export interface GroupScene { landmark: string | null; hint: string | null; subject: string }

const words = (s: string) => s.toLowerCase().match(/[a-z0-9']{3,}/g) ?? []
const GENERIC = new Set(['the', 'and', 'old', 'new', 'park', 'hall', 'centre', 'center', 'street', 'road', 'church', 'house', 'town'])

/** Landmark most often named by the group's venues (whole-name match beats word match); ties go to theme words. */
export function pickGroupLandmark(i: GroupSceneInput): string | null {
  const venues = i.venues.map((v) => v.toLowerCase())
  const theme = new Set([...words(i.name), ...i.tags.flatMap(words)])
  let best: string | null = null
  let bestScore = 0
  for (const lm of i.landmarks) {
    const l = lm.toLowerCase().trim()
    if (!l) continue
    const key = words(l).filter((w) => !GENERIC.has(w))
    let score = 0
    for (const v of venues) {
      if (v.includes(l)) score += 3
      else if (key.length && key.every((w) => v.includes(w))) score += 2
    }
    const desc = (i.descriptions[lm] ?? '').toLowerCase()
    for (const t of theme) if (desc.includes(t) || l.includes(t)) score += 1
    if (score > bestScore) { best = lm; bestScore = score }
  }
  return best
}

/** Subject and place hint for the picture: always staged in the feed's area, at a matched landmark when there is one. */
export function groupScene(i: GroupSceneInput): GroupScene {
  const theme = [i.name, ...i.tags.filter((t) => t.toLowerCase() !== i.name.toLowerCase())].slice(0, 4).join(', ')
  const landmark = pickGroupLandmark(i)
  const desc = landmark ? (i.descriptions[landmark] ?? '').trim() : ''
  const hint = landmark ? (desc ? `${landmark} (${desc.slice(0, 300)})` : landmark) : null
  // One simple subject, not a panorama: the place itself plus one small sign of the theme.
  const subject = landmark
    ? `one simple, close view of ${landmark}${i.region ? ` in ${i.region}` : ''}, with one small clear sign of ${theme}; no crowd, no wide street scene`
    : `one simple object or small corner scene suggesting ${theme}${i.region ? `, set in ${i.region}` : ''}; no crowd, no wide street scene`
  return { landmark, hint, subject }
}
