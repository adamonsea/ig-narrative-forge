import type { supabaseForUser } from "./supabase";
import { decodeEntities } from "./text";

type Db = ReturnType<typeof supabaseForUser>;
export type FeedStory = { id: string; id_type: "pool_id" | "live_id"; list: "pool" | "live"; title: string; source: string; domain: string; date: string | null; matched_terms: string[] };

interface SourceBits { source_name?: string | null; canonical_domain?: string | null }
interface ContentBits { title?: string | null; source_domain?: string | null; published_at?: string | null }
const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined);

/** Story pool rows of one feed, optionally only the given ids. The id is the pool (topic_article) id. */
export async function poolStories(db: Db, feedId: string, opts: { ids?: string[]; limit?: number } = {}): Promise<FeedStory[]> {
  let q = db.from("topic_articles")
    .select("id,keyword_matches,created_at,shared_article_content(title,source_domain,published_at),content_sources(source_name,canonical_domain)")
    .eq("topic_id", feedId).eq("processing_status", "new").order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  if (opts.ids) q = q.in("id", opts.ids);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((row) => {
    const content = one(row.shared_article_content as ContentBits | ContentBits[] | null);
    const source = one(row.content_sources as SourceBits | SourceBits[] | null);
    return {
      id: String(row.id), id_type: "pool_id" as const, list: "pool" as const,
      title: decodeEntities(content?.title), source: source?.source_name ?? content?.source_domain ?? "",
      domain: source?.canonical_domain ?? content?.source_domain ?? "", date: content?.published_at ?? String(row.created_at),
      matched_terms: (row.keyword_matches as string[] | null) ?? [],
    };
  });
}

/** Live now stories of one feed, optionally only the given ids. The id is the story id. */
export async function liveStories(db: Db, feedId: string, opts: { ids?: string[]; limit?: number } = {}): Promise<FeedStory[]> {
  let q = db.from("stories")
    .select("id,title,publication_name,published_at,created_at,topic_articles!inner(topic_id,keyword_matches,content_sources(source_name,canonical_domain),shared_article_content(source_domain))")
    .eq("topic_articles.topic_id", feedId).eq("status", "published").eq("is_published", true)
    .order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  if (opts.ids) q = q.in("id", opts.ids);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((row) => {
    const article = one(row.topic_articles as unknown as { keyword_matches?: string[] | null; content_sources?: SourceBits | SourceBits[] | null; shared_article_content?: ContentBits | ContentBits[] | null } | null);
    const source = one(article?.content_sources);
    const content = one(article?.shared_article_content);
    return {
      id: String(row.id), id_type: "live_id" as const, list: "live" as const,
      title: decodeEntities(row.title as string | null), source: source?.source_name ?? (row.publication_name as string | null) ?? content?.source_domain ?? "",
      domain: source?.canonical_domain ?? content?.source_domain ?? "", date: (row.published_at as string | null) ?? String(row.created_at),
      matched_terms: article?.keyword_matches ?? [],
    };
  });
}
