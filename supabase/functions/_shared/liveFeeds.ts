// Only live feeds are gathered. Missing, switched-off and archived feeds all fail closed.
// No result cache: archiving stops the next run and un-archiving restores it immediately.
// deno-lint-ignore no-explicit-any
export async function isArchivedFeed(service: any, topicId: string | null | undefined): Promise<boolean> {
  if (!topicId) return true;
  const { data, error } = await service.from('topics').select('is_active, is_archived').eq('id', topicId).maybeSingle();
  return Boolean(error || !data || data.is_archived === true || data.is_active === false);
}

/** A news source needs an active base row, an active link to the named feed, and a live feed. */
// deno-lint-ignore no-explicit-any
export async function canGatherSource(service: any, topicId: string | null | undefined, sourceId: string | null | undefined): Promise<boolean> {
  if (!sourceId) return Boolean(topicId) && !(await isArchivedFeed(service, topicId));
  if (topicId && await isArchivedFeed(service, topicId)) return false;
  const { data: source, error } = await service.from('content_sources').select('topic_id, is_active').eq('id', sourceId).maybeSingle();
  if (error || source?.is_active !== true) return false;
  const feedId = topicId ?? source.topic_id;
  if (!feedId || (!topicId && await isArchivedFeed(service, feedId))) return false;
  const { data: link, error: linkError } = await service.from('topic_sources').select('is_active').eq('topic_id', feedId).eq('source_id', sourceId).maybeSingle();
  return !linkError && link?.is_active === true;
}
