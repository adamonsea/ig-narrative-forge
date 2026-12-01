import { llmFetch } from './llm-router.ts';
// Shared helpers for the story categorisation system.

export interface CategoryRow {
  id: string;
  topic_id: string | null;
  parent_id: string | null;
  slug: string;
  name: string;
  description?: string | null;
  is_active: boolean;
}

/**
 * The shared global category set is a LOCAL NEWS taxonomy (courts, council,
 * planning...). It only applies to regional feeds; every other feed uses only
 * its own feed-specific categories. Keep in step with useStoryCategories.
 */
export function usesGlobalTaxonomy(topicType: string | null | undefined): boolean {
  return topicType === 'regional';
}

/**
 * Load the taxonomy available to a topic: regional feeds get the shared global
 * set plus any feed-specific categories (feed-specific slugs win); other feeds
 * get only their own categories.
 */
export async function loadTaxonomy(service: any, topicId: string): Promise<CategoryRow[]> {
  const { data: topic } = await service
    .from('topics')
    .select('topic_type')
    .eq('id', topicId)
    .maybeSingle();
  const includeGlobal = usesGlobalTaxonomy(topic?.topic_type);

  let query = service
    .from('story_categories')
    .select('id, topic_id, parent_id, slug, name, description, is_active');
  query = includeGlobal
    ? query.or(`topic_id.is.null,topic_id.eq.${topicId}`)
    : query.eq('topic_id', topicId);
  const { data, error } = await query
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) throw new Error(`Failed to load taxonomy: ${error.message}`);

  const bySlug = new Map<string, CategoryRow>();
  for (const row of (data ?? []) as CategoryRow[]) {
    const existing = bySlug.get(row.slug);
    if (!existing || (row.topic_id && !existing.topic_id)) bySlug.set(row.slug, row);
  }
  return Array.from(bySlug.values());
}

/** Render the taxonomy as a compact prompt-friendly tree. */
export function taxonomyPrompt(categories: CategoryRow[]): string {
  const parents = categories.filter((c) => !c.parent_id);
  const children = categories.filter((c) => c.parent_id);
  return parents
    .map((p) => {
      const subs = children.filter((c) => c.parent_id === p.id);
      const subText = subs.length ? ` [sub: ${subs.map((s) => s.slug).join(', ')}]` : '';
      return `- ${p.slug} — ${p.name}${p.description ? `: ${p.description}` : ''}${subText}`;
    })
    .join('\n');
}

/** Strip markdown fences and parse JSON from an LLM response. */
export function parseJson<T>(raw: string): T {
  let text = (raw ?? '').trim();
  text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const first = text.search(/[[{]/);
  if (first > 0) text = text.slice(first);
  const lastArr = text.lastIndexOf(']');
  const lastObj = text.lastIndexOf('}');
  const last = Math.max(lastArr, lastObj);
  if (last > -1) text = text.slice(0, last + 1);
  return JSON.parse(text) as T;
}

/**
 * Tolerant JSON parse for LLM output that may be truncated by max_tokens.
 * Falls back to closing any open strings/brackets and dropping the trailing
 * incomplete element so we still recover the categories produced so far.
 */
export function parseJsonSalvage<T>(raw: string): T {
  try {
    return parseJson<T>(raw);
  } catch {
    let text = (raw ?? '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const first = text.search(/[[{]/);
    if (first > 0) text = text.slice(first);

    // Walk the text tracking structure; remember the last position where the
    // document could be safely closed (end of a complete array/object element).
    const stack: string[] = [];
    let inString = false;
    let escaped = false;
    let safeEnd = -1;
    let safeStack: string[] = [];

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
      else if (ch === '}' || ch === ']') {
        stack.pop();
        if (stack.length > 0) {
          safeEnd = i;
          safeStack = [...stack];
        }
      }
    }

    if (safeEnd === -1) throw new Error('Unable to salvage JSON from model output');
    const closed = text.slice(0, safeEnd + 1) + safeStack.reverse().join('');
    return JSON.parse(closed) as T;
  }
}

// ─── Tagging module (modular core) ───────────────────────────────────────────
// One entry point, `tagItems`: items (title, text) + the feed's existing tags in,
// 1–3 lower-case canonical tags per item out. Events use it now; stories and
// publisher archives later. Feed specifics are passed in, never hard-coded.

export interface TagItem { title: string; text?: string | null; place?: string | null }
export interface TagContext { feedName?: string | null; existingTags: readonly string[] }
export const MAX_TAGS = 3;
const TAG_BATCH = 40;

/** Variants that always land on one base term, whatever the model says. */
const BASE_TERMS: Record<string, string> = {
  xmas: 'christmas', 'x-mas': 'christmas', yuletide: 'christmas', yule: 'christmas', festive: 'christmas', 'festive season': 'christmas',
  pantomime: 'panto', gig: 'live music', gigs: 'live music', 'family friendly': 'family', kids: 'family',
};

export function normaliseTag(raw: string): string | null {
  const t = String(raw ?? '').toLowerCase().replace(/^#/, '').replace(/[^a-z0-9&' -]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length < 2 || t.length > 30 || t.split(' ').length > 3) return null;
  return BASE_TERMS[t] ?? t;
}

export function cleanTags(raw: unknown): string[] {
  const out: string[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const t = normaliseTag(String(r));
    if (t && !out.includes(t)) out.push(t);
    if (out.length === MAX_TAGS) break;
  }
  return out;
}

export function readTagAnswers(raw: string, count: number): Map<number, string[]> {
  const out = new Map<number, string[]>();
  let data: unknown;
  try { data = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return out; }
  const list = Array.isArray(data) ? data : (data as { results?: unknown })?.results;
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    const i = Number((item as { i?: unknown })?.i);
    const tags = cleanTags((item as { tags?: unknown })?.tags);
    if (Number.isInteger(i) && i >= 0 && i < count && tags.length) out.set(i, tags);
  }
  return out;
}

export function tagPrompt(ctx: TagContext): string {
  const known = ctx.existingTags.slice(0, 80);
  return [
    `You tag items${ctx.feedName ? ` for the feed "${ctx.feedName}"` : ''} so similar ones can be grouped.`,
    `Give each item 1-${MAX_TAGS} short lower-case tags (1-3 words) naming its theme, occasion or kind (e.g. christmas, beer festival, live music, family, fringe).`,
    known.length ? `This feed already uses: ${known.join(', ')}. Reuse these first. Only create a new tag when none fits.` : '',
    'Always prefer the common base term: "christmas", never "xmas", "yuletide" or "festive". Singular unless the plural is the usual name.',
    'No place names, dates, venues or prices. Reply with JSON only: {"results":[{"i":0,"tags":["christmas","family"]}]}',
  ].filter(Boolean).join('\n');
}

/** Most-used tags first. */
export function rankTags(rows: readonly (readonly string[] | null)[]): string[] {
  const n = new Map<string, number>();
  for (const r of rows) for (const t of r ?? []) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

export async function tagItems(items: readonly TagItem[], ctx: TagContext): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>();
  const known = [...ctx.existingTags];
  for (let start = 0; start < items.length; start += TAG_BATCH) {
    const batch = items.slice(start, start + TAG_BATCH);
    const lines = batch.map((it, i) => `${i}. ${it.title}${it.place ? ` | ${it.place}` : ''}${it.text ? ` | ${String(it.text).slice(0, 200)}` : ''}`);
    const resp = await llmFetch({
      body: {
        model: 'deepseek-v4-flash', temperature: 0, max_tokens: 1600, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: tagPrompt({ ...ctx, existingTags: known }) }, { role: 'user', content: lines.join('\n') }],
      },
    }, { context: 'tagging' });
    if (!resp.ok) continue;
    const json = await resp.json().catch(() => null);
    for (const [i, tags] of readTagAnswers(String(json?.choices?.[0]?.message?.content ?? ''), batch.length)) {
      out.set(start + i, tags);
      for (const t of tags) if (!known.includes(t)) known.push(t); // later batches reuse new tags
    }
  }
  return out;
}

// ─── Cluster suggestions (pure) ──────────────────────────────────────────────
export const CLUSTER_MIN_EVENTS = 8;
export const VAGUE_CLUSTER_TAGS = new Set(['social', 'business', 'party', 'workshop', 'event', 'meeting', 'talk', 'misc', 'other']);
export const clusterThreshold = (total: number) => Math.min(CLUSTER_MIN_EVENTS, Math.ceil(total * 0.15));

/** "live music" → "Live music". */
export const clusterName = (tag: string) => tag.charAt(0).toUpperCase() + tag.slice(1);

/** Words naming the feed's whole subject (name, region, handle), which never make a cluster. */
export function subjectWords(...parts: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  for (const p of parts) for (const w of String(p ?? '').toLowerCase().split(/[^a-z0-9]+/)) if (w.length > 2) out.add(w);
  return out;
}

/**
 * Strong browseable themes, biggest first. A strict majority overlap folds a smaller
 * tag into the larger theme; decided themes can absorb duplicates without being changed.
 */
export function pickClusterSuggestions(
  events: readonly { tags: readonly string[] | null }[],
  existing: readonly { tags: readonly string[] }[],
  subject: Set<string>,
): { tag: string; tags: string[]; count: number }[] {
  const members = new Map<string, Set<number>>();
  events.forEach((e, i) => {
    for (const raw of e.tags ?? []) {
      const tag = normaliseTag(raw);
      if (!tag || VAGUE_CLUSTER_TAGS.has(tag) || tag.split(' ').some((w) => subject.has(w))) continue;
      const set = members.get(tag) ?? new Set<number>();
      set.add(i);
      members.set(tag, set);
    }
  });
  const known = new Set(existing.flatMap((c) => c.tags.map((t) => normaliseTag(t) ?? t)));
  const threshold = clusterThreshold(events.length);
  const groups: { tag: string; tags: string[]; members: Set<number>; baseCount: number }[] = [];
  for (const [tag, ids] of [...members.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))) {
    const larger = groups.find((g) => g.baseCount > ids.size && [...ids].filter((id) => g.members.has(id)).length > ids.size / 2);
    if (larger) {
      // Never change or revive a Featured/Dismissed group or its tags.
      if (!known.has(tag) && !larger.tags.some((t) => known.has(t))) {
        larger.tags.push(tag);
        for (const id of ids) larger.members.add(id);
      }
      continue;
    }
    if (ids.size >= threshold || known.has(tag)) groups.push({ tag, tags: [tag], members: ids, baseCount: ids.size });
  }
  return groups.filter((g) => !g.tags.some((t) => known.has(t)))
    .map((g) => ({ tag: g.tag, tags: g.tags, count: g.members.size }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
