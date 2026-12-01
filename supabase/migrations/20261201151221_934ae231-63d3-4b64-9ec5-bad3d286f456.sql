ALTER TABLE public.topic_event_clusters
  ADD COLUMN pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN art_category text,
  ADD COLUMN art_image_url text,
  ADD COLUMN accent_color text CHECK (accent_color IS NULL OR accent_color ~ '^#[0-9A-Fa-f]{6}$');
CREATE UNIQUE INDEX topic_event_clusters_one_pin ON public.topic_event_clusters(topic_id) WHERE pinned;

DROP FUNCTION public.get_topic_event_clusters(uuid);
CREATE FUNCTION public.get_topic_event_clusters(p_topic_id uuid)
RETURNS TABLE (id uuid, name text, tags text[], status text, upcoming integer, pinned boolean, art_category text, art_image_url text, accent_color text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
  SELECT c.id, c.name, c.tags, c.status,
    (SELECT count(*)::int FROM public.events e
      WHERE e.topic_id = c.topic_id AND e.tags && c.tags
        AND e.start_date >= public.london_today() AND e.status IN ('published','pending')),
    c.pinned, c.art_category, c.art_image_url, c.accent_color
  FROM public.topic_event_clusters c WHERE c.topic_id = p_topic_id
  ORDER BY c.status, c.name;
END $$;
REVOKE ALL ON FUNCTION public.get_topic_event_clusters(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_event_clusters(uuid) TO authenticated;

-- Owner/team: pin one group, set its picture and colour.
CREATE OR REPLACE FUNCTION public.set_event_cluster_look(p_cluster_id uuid, p_pinned boolean, p_art_category text, p_art_image_url text, p_accent_color text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t uuid;
BEGIN
  SELECT topic_id INTO t FROM public.topic_event_clusters WHERE id = p_cluster_id;
  IF t IS NULL OR NOT public.can_manage_topic(t) THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF p_art_image_url IS NOT NULL AND p_art_image_url NOT LIKE current_setting('app.settings.supabase_url', true) || '%'
     AND p_art_image_url !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/visuals/' THEN
    RAISE EXCEPTION 'bad image';
  END IF;
  IF p_pinned THEN UPDATE public.topic_event_clusters SET pinned=false WHERE topic_id=t AND id<>p_cluster_id AND pinned; END IF;
  UPDATE public.topic_event_clusters SET pinned=coalesce(p_pinned,false), art_category=nullif(p_art_category,''),
    art_image_url=nullif(p_art_image_url,''), accent_color=nullif(p_accent_color,''), updated_at=now()
  WHERE id=p_cluster_id;
END $$;
REVOKE ALL ON FUNCTION public.set_event_cluster_look(uuid,boolean,text,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_event_cluster_look(uuid,boolean,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_event_themes(p_topic_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.topics t WHERE t.id=p_topic_id AND NOT coalesce(t.is_archived,false) AND (t.is_public AND t.is_active)) THEN RETURN '[]'::jsonb; END IF;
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
      SELECT c.id,c.name,c.pinned,c.art_category,c.art_image_url,c.accent_color, count(v.id)::int AS upcoming,
        count(v.id) FILTER (WHERE v.start_date <= (SELECT d FROM today) + 13)::int AS next14,
        jsonb_agg(jsonb_build_object('id',v.id,'title',v.title,'start_date',v.start_date,'start_time',v.start_time,'location',v.location,'source_url',v.source_url,'source_name',v.source_name,'description',v.description)
          ORDER BY v.start_date,v.start_time NULLS LAST,v.title,v.id) AS events
      FROM public.topic_event_clusters c JOIN visible v ON v.tags && c.tags
      WHERE c.topic_id=p_topic_id AND c.status='active'
      GROUP BY c.id HAVING count(v.id)>=3
    ) SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'upcoming',g.upcoming,'next14',g.next14,'pinned',g.pinned,
        'art_category',g.art_category,'art_image_url',g.art_image_url,'accent_color',g.accent_color,'events',
        (SELECT jsonb_agg(x.value ORDER BY x.ordinality) FROM jsonb_array_elements(g.events) WITH ORDINALITY x WHERE x.ordinality<=24))
      ORDER BY g.pinned DESC, g.next14 DESC, g.events->0->>'start_date', g.name,g.id),'[]'::jsonb) FROM groups g
  );
END $function$;