CREATE OR REPLACE FUNCTION public._impl_source_value(p_topic_id uuid DEFAULT NULL)
RETURNS TABLE(topic_id uuid, kind text, source_id uuid, kept integer, credits numeric, deepseek_calls integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH kept AS (
    SELECT ta.topic_id, 'news'::text AS kind, ta.source_id, count(*)::int AS n
    FROM stories s JOIN topic_articles ta ON ta.id = s.topic_article_id
    WHERE (p_topic_id IS NULL OR ta.topic_id = p_topic_id) AND ta.source_id IS NOT NULL
      AND s.is_published = true AND s.created_at >= now() - interval '30 days'
    GROUP BY ta.topic_id, ta.source_id
    UNION ALL
    SELECT e.topic_id, 'events'::text, e.event_source_id, count(*)::int
    FROM events e
    WHERE (p_topic_id IS NULL OR e.topic_id = p_topic_id) AND e.event_source_id IS NOT NULL
      AND e.status = 'published' AND e.created_at >= now() - interval '30 days'
    GROUP BY e.topic_id, e.event_source_id
  ), spend AS (
    -- Lovable credits as recorded; dollar costs (Firecrawl, pictures) at $0.25 a credit. DeepSeek has no price, so it is counted, not costed.
    SELECT u.topic_id, u.source_id,
           sum(coalesce(u.credits, 0) + coalesce(u.cost_usd, 0) / 0.25) AS credits,
           (count(*) FILTER (WHERE u.service_name = 'deepseek'))::int AS deepseek
    FROM api_usage u
    WHERE u.source_id IS NOT NULL AND u.topic_id IS NOT NULL AND NOT coalesce(u.is_test, false)
      AND u.created_at >= now() - interval '30 days'
      AND (p_topic_id IS NULL OR u.topic_id = p_topic_id)
    GROUP BY u.topic_id, u.source_id
  ), src AS (
    SELECT ts.topic_id, 'news'::text AS kind, ts.source_id FROM topic_sources ts WHERE p_topic_id IS NULL OR ts.topic_id = p_topic_id
    UNION ALL
    SELECT es.topic_id, 'events'::text, es.id FROM event_sources es WHERE p_topic_id IS NULL OR es.topic_id = p_topic_id
  )
  SELECT src.topic_id, src.kind, src.source_id, coalesce(k.n, 0), round(coalesce(sp.credits, 0), 2), coalesce(sp.deepseek, 0)
  FROM src
  LEFT JOIN kept k ON k.topic_id = src.topic_id AND k.kind = src.kind AND k.source_id = src.source_id
  LEFT JOIN spend sp ON sp.topic_id = src.topic_id AND sp.source_id = src.source_id
$$;
REVOKE ALL ON FUNCTION public._impl_source_value(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._impl_source_value(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.get_topic_source_value(p_topic_id uuid)
RETURNS TABLE(kind text, source_id uuid, kept integer, credits numeric, deepseek_calls integer, quiet_reads integer, last_new_at timestamptz, listing boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF p_topic_id IS NULL OR NOT public.can_manage_topic(p_topic_id) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT v.kind, v.source_id, v.kept, v.credits, v.deepseek_calls, ts.quiet_reads, ts.last_new_at, false
    FROM public._impl_source_value(p_topic_id) v
    JOIN public.topic_sources ts ON ts.topic_id = v.topic_id AND ts.source_id = v.source_id
    WHERE v.kind = 'news'
    UNION ALL
    SELECT v.kind, v.source_id, v.kept, v.credits, v.deepseek_calls, es.quiet_reads, es.last_new_at, coalesce(es.last_event_count, 0) > 0
    FROM public._impl_source_value(p_topic_id) v
    JOIN public.event_sources es ON es.id = v.source_id
    WHERE v.kind = 'events';
END;
$$;
REVOKE ALL ON FUNCTION public.get_topic_source_value(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_source_value(uuid) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.get_topic_source_checks(uuid);

CREATE OR REPLACE FUNCTION public.admin_feed_sources()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = (select auth.uid()) AND role IN ('admin','superadmin')) THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN COALESCE((
    WITH v AS MATERIALIZED (SELECT * FROM public._impl_source_value(NULL))
    SELECT jsonb_agg(f ORDER BY f->>'owner', f->>'name')
    FROM (
      SELECT jsonb_build_object(
        'topic_id', t.id, 'name', t.name, 'slug', t.slug,
        'owner', COALESCE(u.email, ''),
        'sources', COALESCE((
          SELECT jsonb_agg(s ORDER BY s->>'kind' DESC, s->>'name') FROM (
            SELECT jsonb_build_object(
              'id', cs.id, 'kind', 'news',
              'name', cs.source_name, 'url', cs.feed_url,
              'active', (ts.is_active AND cs.is_active),
              'last_run_at', r.started_at,
              'last_stored', r.articles_stored,
              'last_method', r.method,
              'last_error', COALESCE(NULLIF(r.error_detail, ''), r.error_code),
              'stored_7d', COALESCE(w.stored, 0),
              'runs_7d', COALESCE(w.runs, 0),
              'health', h.status,
              'health_reason', h.reason_detail,
              'kept_30d', COALESCE(sv.kept, 0),
              'credits_30d', COALESCE(sv.credits, 0),
              'deepseek_30d', COALESCE(sv.deepseek_calls, 0)
            ) AS s
            FROM topic_sources ts
            JOIN content_sources cs ON cs.id = ts.source_id
            LEFT JOIN v sv ON sv.topic_id = t.id AND sv.kind = 'news' AND sv.source_id = cs.id
            LEFT JOIN LATERAL (
              SELECT sr.started_at, sr.articles_stored, sr.method, sr.error_code, sr.error_detail
              FROM scrape_runs sr WHERE sr.source_id = cs.id AND sr.topic_id = t.id
              ORDER BY sr.started_at DESC LIMIT 1
            ) r ON true
            LEFT JOIN LATERAL (
              SELECT sum(sr.articles_stored)::int AS stored, count(*)::int AS runs
              FROM scrape_runs sr WHERE sr.source_id = cs.id AND sr.topic_id = t.id
                AND sr.started_at > now() - interval '7 days'
            ) w ON true
            LEFT JOIN LATERAL (
              SELECT c.status, c.reason_detail FROM source_health_checks c
              WHERE c.source_id = cs.id AND c.topic_id = t.id ORDER BY c.checked_at DESC LIMIT 1
            ) h ON true
            WHERE ts.topic_id = t.id
            UNION ALL
            SELECT jsonb_build_object(
              'id', es.id, 'kind', 'events',
              'name', es.name, 'url', es.url,
              'active', es.is_active,
              'last_run_at', es.last_checked_at,
              'last_stored', es.last_event_count,
              'last_method', es.kind,
              'last_error', es.last_error,
              'stored_7d', NULL, 'runs_7d', NULL,
              'health', h.status,
              'health_reason', h.reason_detail,
              'kept_30d', COALESCE(sv.kept, 0),
              'credits_30d', COALESCE(sv.credits, 0),
              'deepseek_30d', COALESCE(sv.deepseek_calls, 0)
            )
            FROM event_sources es
            LEFT JOIN v sv ON sv.topic_id = t.id AND sv.kind = 'events' AND sv.source_id = es.id
            LEFT JOIN LATERAL (
              SELECT c.status, c.reason_detail FROM source_health_checks c
              WHERE c.source_id = es.id AND c.topic_id = t.id ORDER BY c.checked_at DESC LIMIT 1
            ) h ON true
            WHERE es.topic_id = t.id
          ) x
        ), '[]'::jsonb)
      ) AS f
      FROM topics t
      LEFT JOIN auth.users u ON u.id = t.created_by
      WHERE COALESCE(t.is_archived, false) = false
    ) y
  ), '[]'::jsonb);
END $function$;
REVOKE ALL ON FUNCTION public.admin_feed_sources() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_feed_sources() TO authenticated, service_role;