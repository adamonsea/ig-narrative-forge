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
              'health_reason', h.reason_detail
            ) AS s
            FROM topic_sources ts
            JOIN content_sources cs ON cs.id = ts.source_id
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
              'health_reason', h.reason_detail
            )
            FROM event_sources es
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