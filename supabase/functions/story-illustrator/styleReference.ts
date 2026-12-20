// Style card reference pictures (Illustration module): an owner's own example pictures, saved in
// that feed's folder. Only pictures saved here can be attached to the feed's pictures (styleCard.ts).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireTopicManager } from '../_shared/auth.ts'
import { referenceFolder } from '../_shared/styleCard.ts'

const MAX_UPLOAD = 3 * 1024 * 1024
const TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })

/** The first bytes say what the file really is, whatever type the browser claimed. */
export function sniffImageType(bytes: Uint8Array): string | null {
  if (bytes.length > 12 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length > 12 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  return null
}

export async function handleStyleReferenceUpload(req: Request, body: any, cors: Record<string, string>): Promise<Response> {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
  const topicId = typeof body?.topicId === 'string' ? body.topicId : ''
  if (!/^[0-9a-f-]{36}$/i.test(topicId)) return json({ error: 'Invalid request' }, 400, cors)
  // Owner or admin of this feed only.
  const denied = await requireTopicManager(req, service, topicId, cors)
  if (denied) return denied

  // The feed's three newest live stories, to preview a style on.
  if (body.styleReference === 'stories') {
    const { data: rows } = await service.from('stories')
      .select('id, title, topic_article:topic_article_id!inner(topic_id)')
      .eq('topic_article.topic_id', topicId).eq('status', 'published').eq('is_published', true)
      .order('created_at', { ascending: false }).limit(3)
    return json({ stories: (rows ?? []).map((r: { id: string; title: string | null }) => ({ id: r.id, title: r.title ?? '' })) }, 200, cors)
  }

  if (typeof body.data !== 'string' || body.data.length > MAX_UPLOAD * 1.4) return json({ error: 'Picture is over 3MB' }, 400, cors)
  let bytes: Uint8Array
  try { bytes = Uint8Array.from(atob(body.data), (ch) => ch.charCodeAt(0)) } catch { return json({ error: 'Use a JPG, PNG or WebP picture' }, 400, cors) }
  if (bytes.length > MAX_UPLOAD) return json({ error: 'Picture is over 3MB' }, 400, cors)
  const type = sniffImageType(bytes)
  const ext = type ? TYPES[type] : undefined
  if (!type || !ext) return json({ error: 'Use a JPG, PNG or WebP picture' }, 400, cors)

  const path = `${referenceFolder(topicId)}${crypto.randomUUID()}.${ext}`
  const { error } = await service.storage.from('visuals').upload(path, bytes, { contentType: type })
  if (error) { console.error('style reference upload', error.message); return json({ error: 'Picture could not be saved' }, 500, cors) }
  return json({ url: `${url}/storage/v1/object/public/visuals/${path}` }, 200, cors)
}
