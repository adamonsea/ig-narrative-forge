import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

export interface AuthedUser {
  id: string;
  email?: string;
}

/** Verify the Bearer JWT and return the authenticated user, or null. */
export async function getUser(req: Request): Promise<AuthedUser | null> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.replace('Bearer ', '');
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) return null;
  return { id: data.user.id, email: data.user.email ?? undefined };
}

/** Check if a user has the admin role. */
export async function isAdmin(service: any, userId: string): Promise<boolean> {
  const { data } = await service
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .in('role', ['admin', 'superadmin'])
    .limit(1)
    .maybeSingle();
  return !!data;
}

/** Check if a user owns a topic (creator) or is an admin. */
export async function userOwnsTopic(service: any, userId: string, topicId: string): Promise<boolean> {
  const { data } = await service
    .from('topics')
    .select('created_by')
    .eq('id', topicId)
    .maybeSingle();
  if (data?.created_by === userId) return true;
  if (await isAdmin(service, userId)) return true;
  // Agency staff manage every feed in their agency (agency accounts switch on).
  const { data: af } = await service.from('agency_feeds').select('agency_id').eq('topic_id', topicId).maybeSingle();
  if (!af) return false;
  const { data: m } = await service.from('agency_members').select('user_id').eq('agency_id', af.agency_id).eq('user_id', userId).maybeSingle();
  if (!m) return false;
  const { data: on } = await service.rpc('agencies_enabled');
  return on === true;
}

/** Authoritative server-side Pro check. Includes active vouchers and product-owner access. */
export async function hasProAccess(service: any, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const { data, error } = await service.rpc('has_pro_access', { p_user_id: userId });
  if (error) {
    console.error('Pro access check failed:', error.message);
    return false;
  }
  return data === true;
}

/** Resolve the owning topic_id for a story via its article chain. */
export async function topicIdForStory(service: any, storyId: string): Promise<string | null> {
  const { data: story } = await service
    .from('stories')
    .select('article_id, topic_article_id')
    .eq('id', storyId)
    .maybeSingle();
  if (!story) return null;
  if (story.topic_article_id) {
    const { data } = await service
      .from('topic_articles')
      .select('topic_id')
      .eq('id', story.topic_article_id)
      .maybeSingle();
    if (data?.topic_id) return data.topic_id;
  }
  if (story.article_id) {
    const { data } = await service
      .from('articles')
      .select('topic_id')
      .eq('id', story.article_id)
      .maybeSingle();
    if (data?.topic_id) return data.topic_id;
  }
  return null;
}

export function unauthorized(corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify({ error: 'Unauthorized' }), {
    status: 401,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function forbidden(corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify({ error: 'Forbidden' }), {
    status: 403,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** True when the caller presents the service-role key (internal/cron callers). */
export function isServiceRole(req: Request): boolean {
  const authHeader = req.headers.get('Authorization');
  const apikey = req.headers.get('apikey');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceKey) return false;
  if (authHeader === `Bearer ${serviceKey}`) return true;
  if (apikey === serviceKey) return true;
  return false;
}

const verifiedServiceTokens = new Set<string>();

/**
 * True for genuine system callers: the exact service key, a service_role JWT whose signature the
 * database accepts (never a decoded-but-unverified role), or the vault job secret.
 */
export async function isSystemCaller(req: Request, service: any): Promise<boolean> {
  if (isServiceRole(req)) return true;
  const jobSecret = req.headers.get('x-sync-secret');
  if (jobSecret) {
    const { data } = await service.rpc('verify_search_sync_secret', { p_secret: jobSecret });
    if (data === true) return true;
  }
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '') || req.headers.get('apikey') || '';
  if (token.split('.').length !== 3) return false;
  if (verifiedServiceTokens.has(token)) return true;
  let role: string | undefined;
  try { role = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))?.role; } catch { return false; }
  if (role !== 'service_role') return false;
  // PostgREST checks the signature; a forged token is rejected.
  const res = await fetch(`${SUPABASE_URL}/rest/v1/feature_flags?select=id&limit=1`, {
    headers: { apikey: token, Authorization: `Bearer ${token}` },
  }).catch(() => null);
  await res?.body?.cancel();
  if (res?.ok) { verifiedServiceTokens.add(token); return true; }
  return false;
}

/** Resolve the feed a source belongs to. */
export async function topicIdForSource(service: any, sourceId: string): Promise<string | null> {
  const { data } = await service.from('content_sources').select('topic_id').eq('id', sourceId).maybeSingle();
  return data?.topic_id ?? null;
}

export interface CallerTarget {
  topicId?: string | null;
  topicIds?: (string | null | undefined)[];
  sourceIds?: (string | null | undefined)[];
  storyId?: string | null;
  articleId?: string | null;
  /** Untargeted calls (no feed named): 'system' (default) = system/admin only; 'open' = scheduled sweep left open. */
  untargeted?: 'system' | 'open';
}

/**
 * The one access check for edge functions that take a feed, source, story or article id.
 * System callers pass. Otherwise every named item must resolve to feeds the signed-in caller manages
 * (creator or admin, matching can_manage_topic). Returns a Response when refused, null when allowed.
 */
export async function requireFeedCaller(
  req: Request, service: any, corsHeaders: Record<string, string>, target: CallerTarget,
): Promise<Response | null> {
  if (await isSystemCaller(req, service)) return null;
  const topics = new Set<string | null>();
  if (target.topicId) topics.add(target.topicId);
  for (const id of target.topicIds ?? []) if (id) topics.add(id);
  for (const id of target.sourceIds ?? []) if (id) topics.add(await topicIdForSource(service, id));
  if (target.storyId) topics.add(await topicIdForStory(service, target.storyId));
  if (target.articleId) {
    const { data } = await service.from('topic_articles').select('topic_id').eq('id', target.articleId).maybeSingle();
    let t = data?.topic_id ?? null;
    if (!t) {
      const { data: a } = await service.from('articles').select('topic_id').eq('id', target.articleId).maybeSingle();
      t = a?.topic_id ?? null;
    }
    topics.add(t);
  }
  if (topics.size === 0) {
    if (target.untargeted === 'open') return null;
    const user = await getUser(req);
    if (!user) return unauthorized(corsHeaders);
    return (await isAdmin(service, user.id)) ? null : forbidden(corsHeaders);
  }
  const user = await getUser(req);
  if (!user) return unauthorized(corsHeaders);
  for (const t of topics) {
    if (!t || !(await userOwnsTopic(service, user.id, t))) return forbidden(corsHeaders);
  }
  return null;
}

/**
 * Gate for owner actions on one feed: service-role callers pass; signed-in callers must own the
 * feed (or be admin). Returns a Response to send back when refused, or null when allowed.
 */
export async function requireTopicManager(
  req: Request, service: any, topicId: string | null | undefined, corsHeaders: Record<string, string>,
): Promise<Response | null> {
  if (await isSystemCaller(req, service)) return null;
  const user = await getUser(req);
  if (!user) return unauthorized(corsHeaders);
  if (!topicId || !(await userOwnsTopic(service, user.id, topicId))) return forbidden(corsHeaders);
  return null;
}

/** Gate for whole-system actions (no single feed): service role or admin only. */
export async function requireSystemOrAdmin(
  req: Request, service: any, corsHeaders: Record<string, string>,
): Promise<Response | null> {
  if (await isSystemCaller(req, service)) return null;
  const user = await getUser(req);
  if (!user) return unauthorized(corsHeaders);
  return (await isAdmin(service, user.id)) ? null : forbidden(corsHeaders);
}
