import { isSystemCaller, requireFeedCaller, requireTopicManager, forbidden } from '../_shared/auth.ts';

/** Authorise both independently supplied IDs; never resolve a legacy ID as a topic item. */
export async function requireWritingTargets(
  req: Request, service: any, headers: Record<string, string>,
  targets: { topicArticleId?: unknown; articleId?: unknown },
): Promise<Response | null> {
  if (await isSystemCaller(req, service)) return null;
  let named = false;
  for (const [table, id] of [
    ['topic_articles', targets.topicArticleId], ['articles', targets.articleId],
  ] as const) {
    if (id == null || id === '') continue;
    if (typeof id !== 'string') return forbidden(headers);
    named = true;
    const { data, error } = await service.from(table).select('topic_id').eq('id', id).maybeSingle();
    const deny = await requireTopicManager(req, service, error ? null : data?.topic_id, headers);
    if (deny) return deny;
  }
  return named ? null : requireFeedCaller(req, service, headers, {});
}