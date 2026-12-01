CREATE OR REPLACE FUNCTION public.get_public_event_themes(p_topic_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT coalesce(public.reader_can_access_feed(p_topic_id), false) THEN RETURN '[]'::jsonb; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.topics WHERE id=p_topic_id AND events_enabled) THEN RETURN '[]'::jsonb; END IF;
  RETURN (
    WITH today AS (SELECT (now() AT TIME ZONE 'Europe/London')::date AS d, (now() AT TIME ZONE 'Europe/London')::time AS t),
    visible AS (
      SELECT DISTINCT ON (lower(btrim(e.title))) e.id,e.title,
        greatest(e.start_date,today.d) AS start_date,
        CASE WHEN e.start_date < today.d THEN NULL::time ELSE e.start_time END AS start_time,
        e.location,e.source_url,e.source_name,e.description,e.tags
      FROM public.events e,today
      WHERE e.topic_id=p_topic_id AND e.status='published'
        AND coalesce(e.end_date,e.start_date)>=today.d
        AND (coalesce(e.end_date,e.start_date)>today.d OR e.start_date<today.d OR e.start_date>today.d
          OR NOT ((e.start_time IS NOT NULL AND e.start_time<today.t) OR (e.start_time IS NULL AND today.t>=time '18:00')))
      ORDER BY lower(btrim(e.title)), greatest(e.start_date,today.d),e.start_time NULLS LAST,(e.location IS NULL),e.created_at,e.id
    ), groups AS (
      SELECT c.id,c.name, count(v.id)::int AS upcoming,
        jsonb_agg(jsonb_build_object('id',v.id,'title',v.title,'start_date',v.start_date,'start_time',v.start_time,'location',v.location,'source_url',v.source_url,'source_name',v.source_name,'description',v.description)
          ORDER BY v.start_date,v.start_time NULLS LAST,v.title,v.id) AS events
      FROM public.topic_event_clusters c JOIN visible v ON v.tags && c.tags
      WHERE c.topic_id=p_topic_id AND c.status='active'
      GROUP BY c.id,c.name HAVING count(v.id)>=3
    ) SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'upcoming',g.upcoming,'events',
        (SELECT jsonb_agg(x.value ORDER BY x.ordinality) FROM jsonb_array_elements(g.events) WITH ORDINALITY x WHERE x.ordinality<=24))
      ORDER BY g.events->0->>'start_date', g.events->0->>'start_time',g.name,g.id),'[]'::jsonb) FROM groups g
  );
END $$;
REVOKE ALL ON FUNCTION public.get_public_event_themes(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_event_themes(uuid) TO anon,authenticated,service_role;