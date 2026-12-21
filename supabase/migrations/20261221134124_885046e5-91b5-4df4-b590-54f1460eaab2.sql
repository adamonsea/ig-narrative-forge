DROP FUNCTION public.get_topic_source_value(uuid);

CREATE FUNCTION public.get_topic_source_value(p_topic_id uuid)
 RETURNS TABLE(kind text, source_id uuid, kept integer, credits numeric, deepseek_calls integer, quiet_reads integer, last_new_at timestamp with time zone, listing boolean, first_check jsonb, added_at timestamp with time zone, last_method text, last_error text, last_ai_pages integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_topic_id IS NULL OR NOT public.can_manage_topic(p_topic_id) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT v.kind, v.source_id, v.kept, v.credits, v.deepseek_calls, ts.quiet_reads, ts.last_new_at, false,
           ts.source_config->'first_check', ts.created_at, r.method::text, r.error_code::text, r.ai_pages_used::int
    FROM public._impl_source_value(p_topic_id) v
    JOIN public.topic_sources ts ON ts.topic_id = v.topic_id AND ts.source_id = v.source_id
    LEFT JOIN LATERAL (
      SELECT sr.method, sr.error_code, sr.ai_pages_used
      FROM public.scrape_runs sr
      WHERE sr.source_id = v.source_id AND sr.topic_id = p_topic_id
      ORDER BY sr.started_at DESC LIMIT 1
    ) r ON true
    WHERE v.kind = 'news'
    UNION ALL
    SELECT v.kind, v.source_id, v.kept, v.credits, v.deepseek_calls, es.quiet_reads, es.last_new_at, coalesce(es.last_event_count, 0) > 0,
           NULL::jsonb, NULL::timestamptz, NULL::text, NULL::text, NULL::int
    FROM public._impl_source_value(p_topic_id) v
    JOIN public.event_sources es ON es.id = v.source_id
    WHERE v.kind = 'events';
END;
$function$;

REVOKE ALL ON FUNCTION public.get_topic_source_value(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_source_value(uuid) TO authenticated, service_role;