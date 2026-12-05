// Archived feeds are not gathered by schedulers. Sources are left untouched, so un-archiving restores gathering.
const cache = new Map<string, { v: boolean; at: number }>();
// deno-lint-ignore no-explicit-any
export async function isArchivedFeed(service: any, topicId: string | null | undefined): Promise<boolean> {
  if (!topicId) return false;
  const hit = cache.get(topicId);
  if (hit && Date.now() - hit.at < 300_000) return hit.v;
  const { data } = await service.from('topics').select('is_archived').eq('id', topicId).maybeSingle();
  const archived = data?.is_archived === true;
  cache.set(topicId, { v: archived, at: Date.now() });
  return archived;
}
