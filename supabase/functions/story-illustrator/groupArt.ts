// Event group pictures (Illustration module): one picture per Featured event group,
// made once in the feed's own style or uploaded by the owner, then saved on the group.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { meterUsage, agencyFeedState, AGENCY_PAUSE_MESSAGES } from '../_shared/allowance.ts'
import { requireTopicManager } from '../_shared/auth.ts'
import { buildIllustrativePrompt, buildPhotographicPrompt, customStyleBrief, extractSubjectMatter } from '../_shared/prompt-helpers.ts'
import { pickIllustrationColours } from '../_shared/illustration-color.ts'
import { loadStyleReferences, STYLE_REFERENCE_NOTE, SUBJECT_REFERENCE_NOTE } from '../_shared/style-references.ts'
import { libraryMatches, groupScene, type GroupScene } from '../_shared/groupScene.ts'
import { colourSetRule, type ColourSet } from '../_shared/illustrationColourSets.ts'
import { pictureCredits, referenceWidth, smallerReferencesFor } from '../_shared/rateCard.ts'
import { styleCardFor, cardReferenceUrls, cardPromptLines } from '../_shared/styleCard.ts'
import { HOUSE_STYLE_REFERENCE_URLS } from '../_shared/style-references.ts'

// Exactly the news picture pipeline: same scene writer, 'quick' screen-print brief, gpt-image-2 low, the feed's
// style card and its reference pictures, and the same Standard price from the rate card.
export const groupArtCredits = (references: boolean, smallerReferences = true) => pictureCredits({ tier: 'standard', references, smallerReferences })
const GROUP_ART_QUALITY = 'low'
const TRADEMARK_RULE = 'Never depict trademarked, copyrighted or franchise characters, creatures, mascots, logos, brand marks or product packaging; use only original, generic shapes.'

/** Scene-writer direction for a group: show what the events mean and feel like, not a venue or a poster. */
export const EVENT_SCENE_DIRECTION = 'These are upcoming local events that belong together as one group. Show what this kind of event is about and how it feels to be there: the activity, the people taking part and the atmosphere (e.g. visitors studying big canvases at an exhibition, a band playing to a small crowd, families round a lit Christmas tree). One clear moment. Any venue is only a simple background. Not a poster, not a listing, not a building portrait. Name no real people.'

/** The events the scene writer reads, as story-like text. */
export function groupStoryText(name: string, events: Array<{ title?: string | null; description?: string | null }>): Array<{ content: string }> {
  const lines = events.slice(0, 12).map((e) => [e.title, (e.description ?? '').slice(0, 160)].filter(Boolean).join(': ')).filter(Boolean)
  return [{ content: `Event group: ${name}` }, ...lines.map((content) => ({ content }))]
}
const MAX_UPLOAD = 3 * 1024 * 1024
const TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }


/** Prompt for a group picture: the group's theme, the feed's style, one colour, no text. */
export function groupArtPrompt(name: string, tags: string[], style: string | null, color: string | null, region?: string | null, set?: ColourSet | null, scene?: GroupScene | null, subject?: string | null): string {
  const theme = [name, ...tags.filter((t) => t.toLowerCase() !== name.toLowerCase())].slice(0, 4).join(', ')
  const what = subject ?? scene?.subject ?? `${theme}: people taking part, the moment that makes this kind of event`
  const ink = color ?? '#10B981'
  const title = `${name} events`
  // Same briefs as story pictures for every style; satirical has no story to joke about, so it uses the house brief as news does when no gag fits.
  const custom = style ? customStyleBrief(style, what, title, scene?.hint ? ` Location: ${scene.hint}.` : region ? ` Set in ${region}.` : '', ink) : null
  let p = custom ?? (style === 'editorial_photographic'
    ? buildPhotographicPrompt('uplifting', what, title, ink, region ?? undefined, scene?.hint ?? null)
    : buildIllustrativePrompt('uplifting', what, title, ink, region ?? undefined, scene?.hint ?? null, 'quick'))
  if (set && style !== 'editorial_photographic') p += colourSetRule(set)
  return `${p} ${TRADEMARK_RULE}${LETTERBOX_RULE}`
}

/** The group card shows the picture as a wide letterbox band with date cards over its centre; compose for that, not a 3:2 story cover. */
export const LETTERBOX_RULE = '\n\nFORMAT (overrides any 3:2 composition above): this picture is shown as a WIDE LETTERBOX BAND, about 2.2:1. ' +
  'Only the middle horizontal band (roughly the central 60% of the height) is visible; the top and bottom fifths are cropped away. ' +
  'Compose for that band: keep every important shape inside the middle band (a background building may be cut off), with sky and ground as plain flat fill above and below. ' +
  'Small date cards sit over the centre, so keep the centre calm and open, with the main subject spread to the left and right thirds. ' +
  'A wide, low, panoramic arrangement, never a tall or close-cropped subject.'

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })

export async function handleGroupArt(req: Request, body: any, cors: Record<string, string>): Promise<Response> {
  const auth = req.headers.get('Authorization') ?? ''
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
  const isService = auth.replace('Bearer ', '') === (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
  const clusterId = typeof body?.clusterId === 'string' ? body.clusterId : ''
  if (!/^[0-9a-f-]{36}$/i.test(clusterId)) return json({ error: 'Invalid request' }, 400, cors)

  // Signed-in callers only before any lookup, so unknown callers cannot probe which groups exist.
  if (!isService) {
    const token = auth.replace('Bearer ', '')
    const { data: u } = token ? await service.auth.getUser(token) : { data: { user: null } }
    if (!u?.user) return json({ error: 'Unauthorized' }, 401, cors)
  }
  const { data: c } = await service.from('topic_event_clusters').select('id, topic_id, name, tags, status, accent_color').eq('id', clusterId).maybeSingle()
  if (!c) return json({ error: 'Not found' }, 404, cors)
  // Owner/admin of this feed, or the service role (can_manage_topic is not callable by app roles).
  const denied = await requireTopicManager(req, service, c.topic_id, cors)
  if (denied) return denied

  // Library: this feed's own story pictures whose headline fits the group (name, tags, matched venue).
  const libraryOf = async () => {
    const { data: t } = await service.from('topics').select('region, landmarks, landmark_descriptions').eq('id', c.topic_id).single()
    const { data: rows } = await service.from('stories')
      .select('id, title, cover_illustration_url, topic_article:topic_article_id!inner(topic_id)')
      .eq('topic_article.topic_id', c.topic_id).not('cover_illustration_url', 'is', null)
      .order('created_at', { ascending: false }).limit(1000)
    const scene = groupScene({ region: t?.region ?? null, name: c.name, tags: c.tags ?? [], venues: [],
      landmarks: Array.isArray(t?.landmarks) ? t.landmarks.filter((l: unknown): l is string => typeof l === 'string') : [], descriptions: {} })
    return libraryMatches(c.name, c.tags ?? [], scene.landmark, (rows ?? []) as Array<{ id: string; title: string | null; cover_illustration_url: string | null }>)
  }
  if (body.groupArt === 'library') return json({ pictures: await libraryOf() }, 200, cors)

  let bytes: Uint8Array
  let ext: string
  if (body.groupArt === 'reuse') {
    const pick = (await libraryOf()).find((p) => p.storyId === body.storyId)
    if (!pick) return json({ error: 'Picture not found' }, 404, cors)
    let own = false
    try { own = new URL(pick.imageUrl).host === new URL(url).host } catch { own = false }
    if (!own) return json({ error: 'Picture not found' }, 404, cors)
    const r = await fetch(pick.imageUrl)
    if (!r.ok) return json({ error: 'Picture could not be saved' }, 502, cors)
    const type = r.headers.get('content-type') ?? 'image/webp'
    ext = TYPES[type.split(';')[0]] ?? 'webp'
    bytes = new Uint8Array(await r.arrayBuffer())
  } else if (body.groupArt === 'upload') {
    const type = String(body.contentType ?? '')
    ext = TYPES[type] ?? ''
    if (!ext || typeof body.data !== 'string') return json({ error: 'Use a JPG, PNG or WebP picture' }, 400, cors)
    bytes = Uint8Array.from(atob(body.data), (ch) => ch.charCodeAt(0))
    if (bytes.length > MAX_UPLOAD) return json({ error: 'Picture is over 3MB' }, 400, cors)
  } else {
    const { data: t } = await service.from('topics').select('created_by, region, illustration_style, picture_style_card, illustration_primary_color, branding_config, landmarks, landmark_descriptions, landmark_reference_images').eq('id', c.topic_id).single()
    const picked = await pickIllustrationColours(service, c.topic_id, t?.illustration_primary_color ?? '#10B981')
    // Picture colours follow the feed's own picture settings; the group's accent only colours the card.
    const color = picked.color
    // Stage the picture in the feed's own area: the landmark the group's events happen at, with its saved description.
    const today = new Date().toISOString().slice(0, 10)
    const { data: evs } = (c.tags?.length
      ? await service.from('events').select('title, description, location').eq('topic_id', c.topic_id).overlaps('tags', c.tags).gte('start_date', today).order('start_date').limit(60)
      : { data: [] }) as { data: Array<{ title: string | null; description: string | null; location: string | null }> | null }
    const descs = t?.landmark_descriptions && typeof t.landmark_descriptions === 'object' && !Array.isArray(t.landmark_descriptions) ? t.landmark_descriptions as Record<string, string> : {}
    const scene = groupScene({ region: t?.region ?? null, name: c.name, tags: c.tags ?? [], venues: (evs ?? []).map((e) => e.location ?? '').filter(Boolean),
      landmarks: Array.isArray(t?.landmarks) ? t.landmarks.filter((l: unknown): l is string => typeof l === 'string') : [], descriptions: descs })
    console.log('group art scene', c.name, scene.landmark ?? 'local streets')
    const payer = t?.created_by ?? null
    const agencyState = await agencyFeedState(service, c.topic_id)
    if (agencyState.agency && agencyState.pause) return json({ error: AGENCY_PAUSE_MESSAGES[agencyState.pause] ?? 'Paused' }, 402, cors)
    // The feed's style card sets the look and the reference pictures, as for story pictures.
    const card = styleCardFor({ illustration_style: t?.illustration_style, picture_style_card: (t as any)?.picture_style_card })
    const style = card.style
    // A satirical feed has no story to joke about here, so it draws in the house look with the house covers.
    const refUrls = style === 'satirical' && card.references === null
      ? HOUSE_STYLE_REFERENCE_URLS.slice(0, 2)
      : cardReferenceUrls(card, c.topic_id, url, HOUSE_STYLE_REFERENCE_URLS)
    const smallerReferences = await smallerReferencesFor(service)
    const styles = refUrls.length ? await loadStyleReferences(refUrls, referenceWidth(smallerReferences)) : []
    const credits = groupArtCredits(styles.length > 0, smallerReferences && styles.every((r) => r.width === 768))
    const meter = await meterUsage(service, { payerId: payer, topicId: c.topic_id, actor: isService ? 'system' : 'user', kind: 'picture', credits, refId: c.id, chargeUser: true })
    if (meter.charge && payer) {
      const { data: d } = await service.rpc('deduct_user_credits', { p_user_id: payer, p_credits_amount: credits, p_description: `Event group picture: ${c.name}` })
      if (!d?.success) return json({ error: 'Not enough credits' }, 402, cors)
    }
    const key = Deno.env.get('OPENAI_API_KEY')
    // Same scene writer as news pictures, reading the group's own upcoming events.
    const subject = key
      ? await extractSubjectMatter(groupStoryText(c.name, evs ?? []), key, `${c.name} events`, scene.hint, EVENT_SCENE_DIRECTION)
      : null
    console.log('group art subject', subject)
    const prompt = groupArtPrompt(c.name, c.tags ?? [], style, color, t?.region ?? null, picked.set, scene, subject && subject !== 'local news scene' ? subject : null) + cardPromptLines(card)
    // No venue photos: they pulled in architectural detail; the house covers alone set the look.
    const photos: Array<{ blob: Blob; name: string }> = []
    // Moderation is non-deterministic and sometimes trips on real place photos: retry once without them.
    const call = (withPhotos: boolean): Promise<Response> => {
      if (!styles.length) return fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gpt-image-2', prompt, n: 1, size: '1536x1024', quality: GROUP_ART_QUALITY, output_format: 'webp', output_compression: 70 }),
      })
      const refs = withPhotos ? photos : []
      const form = new FormData()
      form.append('model', 'gpt-image-2')
      form.append('prompt', `${prompt}${STYLE_REFERENCE_NOTE}${refs.length ? SUBJECT_REFERENCE_NOTE : ''}`)
      form.append('n', '1'); form.append('size', '1536x1024'); form.append('quality', GROUP_ART_QUALITY)
      form.append('output_format', 'webp'); form.append('output_compression', '70')
      for (const r of [...styles.slice(0, 3), ...refs]) form.append('image[]', r.blob, r.name)
      console.log('group art references', styles.length, 'style', refs.length, 'place')
      return fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form })
    }
    let res = await call(true)
    if (!res.ok && res.status === 400) {
      const text = await res.text()
      console.warn('group art first try refused', text.slice(0, 200))
      res = text.includes('moderation') ? await call(false) : new Response(text, { status: 400 })
    }
    if (!res.ok) {
      console.error('group art generation failed', res.status, (await res.text()).slice(0, 300))
      if (meter.charge && payer) await service.rpc('add_user_credits', { p_user_id: payer, p_credits_amount: credits, p_description: `Refund: event group picture ${c.name}` }).then(() => null, () => null)
      return json({ error: 'Picture could not be made. Try again.' }, 502, cors)
    }
    const b64 = (await res.json())?.data?.[0]?.b64_json
    if (!b64) return json({ error: 'Picture could not be made. Try again.' }, 502, cors)
    bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    ext = 'webp'
  }

  const path = `event-groups/${c.topic_id}/${c.id}-${Date.now()}.${ext}`
  const { error: upErr } = await service.storage.from('visuals').upload(path, bytes, { contentType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}` })
  if (upErr) { console.error('group art upload', upErr.message); return json({ error: 'Picture could not be saved' }, 500, cors) }
  const imageUrl = `${url}/storage/v1/object/public/visuals/${path}`
  await service.from('topic_event_clusters').update({ art_image_url: imageUrl, art_category: null, updated_at: new Date().toISOString() }).eq('id', c.id)
  return json({ imageUrl }, 200, cors)
}
