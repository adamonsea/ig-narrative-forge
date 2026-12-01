/**
 * Category fallback — runs in the background after events are saved, never during
 * a gather. Events the rules left as "Other" (and the owner hasn't set) are asked
 * about once, in one short model call per source; the answer must be one of the
 * feed's own categories or it stays "Other". Owner choices are never touched.
 */
import { llmFetch } from '../_shared/llm-router.ts';
import { STARTING_EVENT_CATEGORIES, SPARE_EVENT_CATEGORIES } from '../_shared/eventCategories.ts';
import { londonToday } from './extract.ts';
import { clusterName, pickClusterSuggestions, rankTags, subjectWords, tagItems } from '../_shared/taxonomy.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
const MAX_TITLES = 40;

const key = (t: string) => t.trim().toLowerCase();

/** The categories this feed may use: the starting ten plus any spare ones it added. */
export function allowedCategories(added: readonly string[]): string[] {
  return [...STARTING_EVENT_CATEGORIES, ...SPARE_EVENT_CATEGORIES.filter((c) => added.includes(c))];
}

/** The model's answer → category per question number; anything not allowed is dropped. */
export function readAnswers(raw: string, count: number, allowed: readonly string[]): Map<number, string> {
  const out = new Map<number, string>();
  let data: unknown;
  try { data = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return out; }
  const list = Array.isArray(data) ? data : (data as { results?: unknown })?.results;
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    const i = Number((item as { i?: unknown })?.i);
    const c = String((item as { category?: unknown })?.category ?? '').toLowerCase().trim();
    if (Number.isInteger(i) && i >= 0 && i < count && allowed.includes(c)) out.set(i, c);
  }
  return out;
}

export async function checkOtherCategories(supabase: Db, topicId: string, sourceId: string): Promise<number> {
  const { data } = await supabase.from('events').select('id, title, description, location')
    .eq('event_source_id', sourceId).eq('event_type', 'other').eq('category_locked', false).eq('category_ai_checked', false)
    .gte('start_date', londonToday()).limit(400);
  const rows = (data || []) as { id: string; title: string; description: string | null; location: string | null }[];
  if (!rows.length) return 0;

  // One question per event name (repeat dates share the answer)
  const byTitle = new Map<string, typeof rows>();
  for (const r of rows) byTitle.set(key(r.title), [...(byTitle.get(key(r.title)) || []), r]);
  const groups = [...byTitle.values()].slice(0, MAX_TITLES);

  const { data: addedRows } = await supabase.from('topic_event_categories').select('category').eq('topic_id', topicId).eq('state', 'added');
  const allowed = allowedCategories((addedRows || []).map((r: { category: string }) => r.category));

  const lines = groups.map((g, i) => {
    const r = g[0];
    return `${i}. ${r.title}${r.location ? ` | ${r.location}` : ''}${r.description ? ` | ${r.description.slice(0, 160)}` : ''}`;
  });
  const resp = await llmFetch({
    body: {
      model: 'deepseek-v4-flash',
      temperature: 0,
      max_tokens: 1200,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `You sort event listings into categories. Allowed: ${allowed.join(', ')}, other. Use "other" unless one clearly fits. Reply with JSON only: {"results":[{"i":0,"category":"music"}]}` },
        { role: 'user', content: lines.join('\n') },
      ],
    },
  }, { context: 'event-category-check' });
  if (!resp.ok) return 0; // try again after the next gather
  const json = await resp.json().catch(() => null);
  const answers = readAnswers(String(json?.choices?.[0]?.message?.content ?? ''), groups.length, allowed);

  let placed = 0;
  const byCategory = new Map<string, string[]>();
  groups.forEach((g, i) => {
    const c = answers.get(i);
    if (c) byCategory.set(c, [...(byCategory.get(c) || []), ...g.map((r) => r.id)]);
  });
  for (const [category, ids] of byCategory) {
    // Only rows still "Other" and not set by the owner in the meantime
    const { count } = await supabase.from('events').update({ event_type: category }, { count: 'exact' })
      .in('id', ids).eq('event_type', 'other').eq('category_locked', false);
    placed += count ?? 0;
  }
  const asked = groups.flatMap((g) => g.map((r) => r.id));
  for (let i = 0; i < asked.length; i += 150) {
    await supabase.from('events').update({ category_ai_checked: true }).in('id', asked.slice(i, i + 150));
  }
  console.log(`category check ${sourceId}: asked ${groups.length}, placed ${placed}`);
  return placed;
}

/** Run after the response; never holds up a gather. */
export function inBackground(task: Promise<unknown>) {
  const safe = task.catch((e) => console.warn('category check failed:', e instanceof Error ? e.message : e));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(safe);
}

/**
 * Event tags: upcoming events with no tags yet get 1–3 tags from the shared tagging
 * module (taxonomy.ts), one question per event name (repeat dates share the answer).
 * Runs in the background after a gather, and as the `tag` backfill action.
 */
export async function tagUpcomingEvents(supabase: Db, topicId: string, maxTitles = 120): Promise<number> {
  const { data } = await supabase.from('events').select('id, title, description, location')
    .eq('topic_id', topicId).is('tags', null).gte('start_date', londonToday()).limit(1000);
  const rows = (data || []) as { id: string; title: string; description: string | null; location: string | null }[];
  if (!rows.length) return 0;
  const byTitle = new Map<string, typeof rows>();
  for (const r of rows) byTitle.set(key(r.title), [...(byTitle.get(key(r.title)) || []), r]);
  const groups = [...byTitle.values()].slice(0, maxTitles);
  const [{ data: used }, { data: topic }] = await Promise.all([
    supabase.from('events').select('tags').eq('topic_id', topicId).not('tags', 'is', null).limit(2000),
    supabase.from('topics').select('name').eq('id', topicId).maybeSingle(),
  ]);
  const answers = await tagItems(
    groups.map((g) => ({ title: g[0].title, text: g[0].description, place: g[0].location })),
    { feedName: topic?.name ?? null, existingTags: rankTags((used || []).map((r: { tags: string[] }) => r.tags)) },
  );
  let tagged = 0;
  for (const [i, tags] of answers) {
    const { count } = await supabase.from('events').update({ tags }, { count: 'exact' }).in('id', groups[i].map((r) => r.id)).is('tags', null);
    tagged += count ?? 0;
  }
  console.log(`event tags ${topicId}: asked ${groups.length}, tagged ${tagged}`);
  return tagged;
}

/** Reconcile suggestions after each gather; every write guards against concurrent owner decisions. */
export async function suggestEventClusters(supabase: Db, topicId: string): Promise<number> {
  const [eventResult, existingResult, topicResult] = await Promise.all([
    supabase.from('events').select('tags').eq('topic_id', topicId)
      .gte('start_date', londonToday()).in('status', ['published', 'pending']).order('id').range(0, 999),
    supabase.from('topic_event_clusters').select('id, name, tags, status').eq('topic_id', topicId),
    supabase.from('topics').select('name, region, slug').eq('id', topicId).maybeSingle(),
  ]);
  if (eventResult.error || existingResult.error || topicResult.error) throw new Error('Could not read event groups');
  // Page all upcoming rows: the threshold denominator includes untagged events too.
  const events = [...(eventResult.data || [])];
  const pageSize = 1000;
  if (events.length === pageSize) {
    for (let from = pageSize; ; from += pageSize) {
      const { data, error } = await supabase.from('events').select('tags').eq('topic_id', topicId)
        .gte('start_date', londonToday()).in('status', ['published', 'pending']).order('id').range(from, from + pageSize - 1);
      if (error) throw error;
      events.push(...(data || []));
      if ((data || []).length < pageSize) break;
    }
  }
  const existing = (existingResult.data || []) as { id: string; name: string; tags: string[]; status: string }[];
  const topic = topicResult.data;
  const picks = pickClusterSuggestions(events, existing.filter((c) => c.status !== 'suggested'), subjectWords(topic?.name, topic?.region, topic?.slug));
  const names = new Set(picks.map((p) => clusterName(p.tag)));
  const obsolete = existing.filter((c) => c.status === 'suggested' && !names.has(c.name)).map((c) => c.id);
  if (obsolete.length) {
    const { error } = await supabase.from('topic_event_clusters').delete().eq('topic_id', topicId).eq('status', 'suggested').in('id', obsolete);
    if (error) throw error;
  }
  for (const p of picks) {
    const { error } = await supabase.from('topic_event_clusters').update({ tags: p.tags })
      .eq('topic_id', topicId).eq('name', clusterName(p.tag)).eq('status', 'suggested');
    if (error) throw error;
  }
  if (!picks.length) return 0;
  const { error } = await supabase.from('topic_event_clusters')
    .upsert(picks.map((p) => ({ topic_id: topicId, name: clusterName(p.tag), tags: p.tags })), { onConflict: 'topic_id,name', ignoreDuplicates: true });
  if (error) console.warn('cluster suggest failed:', error.message);
  return error ? 0 : picks.length;
}

/** Tag new events, then look for clusters (one background chain per gather). */
export const tagThenSuggest = async (supabase: Db, topicId: string) => {
  await tagUpcomingEvents(supabase, topicId);
  return suggestEventClusters(supabase, topicId);
};

