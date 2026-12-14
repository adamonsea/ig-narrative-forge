CREATE OR REPLACE FUNCTION public.event_text_key(t text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT nullif(btrim(regexp_replace(regexp_replace(lower(translate(coalesce(t, ''), '’‘“”–—&', '''''""-- ')), '[^a-z0-9]+', ' ', 'g'), '\s+', ' ', 'g')), '')
$$;

CREATE OR REPLACE FUNCTION public.events_same_place(a text, b text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT event_text_key(a) IS NULL OR event_text_key(b) IS NULL
    OR event_text_key(a) = event_text_key(b)
    OR position(event_text_key(a) IN event_text_key(b)) > 0
    OR position(event_text_key(b) IN event_text_key(a)) > 0
$$;

CREATE TABLE public.event_duplicate_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  other_event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  decision text NOT NULL,
  decided_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX event_duplicate_decisions_pair ON public.event_duplicate_decisions (least(event_id, other_event_id), greatest(event_id, other_event_id));
CREATE INDEX event_duplicate_decisions_other ON public.event_duplicate_decisions (other_event_id) WHERE decision = 'same';
GRANT ALL ON public.event_duplicate_decisions TO service_role;
ALTER TABLE public.event_duplicate_decisions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.validate_event_duplicate_decision()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.decision NOT IN ('same', 'different') THEN RAISE EXCEPTION 'Invalid decision'; END IF;
  IF NEW.event_id = NEW.other_event_id THEN RAISE EXCEPTION 'Same event twice'; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER validate_event_duplicate_decision BEFORE INSERT OR UPDATE ON public.event_duplicate_decisions
  FOR EACH ROW EXECUTE FUNCTION public.validate_event_duplicate_decision();

CREATE OR REPLACE FUNCTION public.event_merged_away(p_event_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM event_duplicate_decisions d WHERE d.other_event_id = p_event_id AND d.decision = 'same')
$$;
REVOKE ALL ON FUNCTION public.event_merged_away(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_merged_away(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.event_more_sources(p_event_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH x AS (SELECT * FROM events WHERE id = p_event_id AND status = 'published'),
  same AS (
    SELECT DISTINCT ON (lower(btrim(y.source_name))) y.source_name, y.source_url, y.created_at
    FROM x JOIN events y ON y.topic_id = x.topic_id AND y.id <> x.id AND y.status = 'published'
    WHERE y.source_url ~* '^https?://' AND coalesce(btrim(y.source_name), '') <> ''
      AND lower(btrim(y.source_name)) IS DISTINCT FROM lower(btrim(x.source_name))
      AND y.source_url IS DISTINCT FROM x.source_url
      AND NOT EXISTS (SELECT 1 FROM event_duplicate_decisions d WHERE d.decision = 'different'
        AND least(d.event_id, d.other_event_id) = least(x.id, y.id) AND greatest(d.event_id, d.other_event_id) = greatest(x.id, y.id))
      AND (
        (event_text_key(y.title) = event_text_key(x.title) AND y.start_date = x.start_date
          AND NOT (x.start_time IS NOT NULL AND y.start_time IS NOT NULL AND x.start_time <> y.start_time)
          AND events_same_place(x.location, y.location))
        OR EXISTS (SELECT 1 FROM event_duplicate_decisions d WHERE d.decision = 'same'
          AND least(d.event_id, d.other_event_id) = least(x.id, y.id) AND greatest(d.event_id, d.other_event_id) = greatest(x.id, y.id))
      )
    ORDER BY lower(btrim(y.source_name)), y.created_at
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('name', btrim(s.source_name), 'url', s.source_url) ORDER BY s.created_at), '[]'::jsonb)
  FROM (SELECT * FROM same ORDER BY created_at LIMIT 4) s
$$;
REVOKE ALL ON FUNCTION public.event_more_sources(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.event_more_sources(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.topic_reader_events(p_topic_id uuid)
RETURNS TABLE(id uuid, start_date date, start_time time without time zone, title text)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  WITH now_l AS (SELECT (now() AT TIME ZONE 'Europe/London') AS ts),
  today AS (SELECT ts::date AS d, ts::time AS t FROM now_l)
  SELECT DISTINCT ON (coalesce(event_text_key(e.title), lower(btrim(e.title)))) e.id, e.start_date, e.start_time, e.title
  FROM events e, today
  WHERE e.topic_id = p_topic_id
    AND e.status = 'published'
    AND e.start_date >= today.d
    AND e.start_date <= today.d + 120
    AND NOT (e.start_date = today.d AND ((e.start_time IS NOT NULL AND e.start_time < today.t) OR (e.start_time IS NULL AND today.t >= time '18:00')))
    AND NOT event_merged_away(e.id)
  ORDER BY coalesce(event_text_key(e.title), lower(btrim(e.title))), e.start_date, e.start_time NULLS LAST, (e.location IS NULL), e.created_at
$function$;

DROP FUNCTION public.get_topic_events_feed(uuid, integer, integer);
CREATE FUNCTION public.get_topic_events_feed(p_topic_id uuid, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, title text, start_date date, start_time time without time zone, location text, source_url text, source_name text, event_type text, price text, is_free boolean, description text, image_path text, more_sources jsonb)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  WITH photos AS (SELECT coalesce((SELECT t.event_photos_enabled FROM topics t WHERE t.id = p_topic_id), false) AS on_),
  page AS (
    SELECT e.id, e.title, e.start_date, e.start_time, e.location, e.source_url, e.source_name, e.event_type, e.price, e.is_free, e.description,
      CASE WHEN photos.on_ AND NOT e.image_hidden THEN e.image_path END AS image_path
    FROM topic_reader_events(p_topic_id) r JOIN events e ON e.id = r.id, photos
    ORDER BY e.start_date, e.start_time NULLS LAST, e.title, e.id
    LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
    OFFSET greatest(coalesce(p_offset, 0), 0)
  )
  SELECT p.*, event_more_sources(p.id) FROM page p
  ORDER BY p.start_date, p.start_time NULLS LAST, p.title, p.id;
$function$;
REVOKE ALL ON FUNCTION public.get_topic_events_feed(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_topic_events_feed(uuid, integer, integer) TO anon, authenticated, service_role;

DROP FUNCTION public.get_topic_whats_on(uuid);
CREATE FUNCTION public.get_topic_whats_on(p_topic_id uuid)
RETURNS TABLE(id uuid, title text, start_date date, start_time time without time zone, location text, source_url text, source_name text, description text, more_sources jsonb)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  WITH now_l AS (SELECT (now() AT TIME ZONE 'Europe/London') AS ts),
  today AS (SELECT ts::date AS d, ts::time AS t FROM now_l),
  firsts AS (
    SELECT DISTINCT ON (coalesce(event_text_key(e.title), lower(btrim(e.title))))
      e.id, e.title, e.start_date, e.start_time, e.location, e.source_url, e.source_name, e.description
    FROM events e, today
    WHERE e.topic_id = p_topic_id AND e.status = 'published'
      AND e.start_date >= today.d AND e.start_date <= today.d + 31
      AND NOT (e.start_date = today.d AND ((e.start_time IS NOT NULL AND e.start_time < today.t) OR (e.start_time IS NULL AND today.t >= time '18:00')))
      AND NOT event_merged_away(e.id)
    ORDER BY coalesce(event_text_key(e.title), lower(btrim(e.title))), e.start_date, e.start_time NULLS LAST, (e.location IS NULL), e.created_at
  ),
  shown AS (SELECT f.* FROM firsts f ORDER BY f.start_date, f.start_time NULLS LAST, f.title LIMIT 60)
  SELECT s.*, event_more_sources(s.id) FROM shown s ORDER BY s.start_date, s.start_time NULLS LAST, s.title;
$function$;
REVOKE ALL ON FUNCTION public.get_topic_whats_on(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_topic_whats_on(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_event_duplicate_checks(p_topic_id uuid)
RETURNS TABLE(event_id uuid, other_event_id uuid, title text, other_title text, start_date date, start_time time without time zone, other_start_time time without time zone, location text, other_location text, source_name text, other_source_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN QUERY
  WITH today AS (SELECT (now() AT TIME ZONE 'Europe/London')::date AS d),
  live AS (
    SELECT e.* FROM events e, today
    WHERE e.topic_id = p_topic_id AND e.status = 'published' AND e.start_date >= today.d AND NOT event_merged_away(e.id)
  )
  SELECT a.id, b.id, a.title, b.title, a.start_date, a.start_time, b.start_time, a.location, b.location, a.source_name, b.source_name
  FROM live a JOIN live b ON b.start_date = a.start_date AND (a.created_at < b.created_at OR (a.created_at = b.created_at AND a.id < b.id))
  WHERE lower(btrim(coalesce(a.source_name, ''))) <> lower(btrim(coalesce(b.source_name, '')))
    AND NOT (a.start_time IS NOT NULL AND b.start_time IS NOT NULL AND a.start_time <> b.start_time)
    AND (similarity(event_text_key(a.title), event_text_key(b.title)) >= 0.45
      OR position(event_text_key(a.title) IN event_text_key(b.title)) > 0
      OR position(event_text_key(b.title) IN event_text_key(a.title)) > 0)
    AND NOT (event_text_key(a.title) = event_text_key(b.title) AND events_same_place(a.location, b.location))
    AND NOT EXISTS (SELECT 1 FROM event_duplicate_decisions d
      WHERE least(d.event_id, d.other_event_id) = least(a.id, b.id) AND greatest(d.event_id, d.other_event_id) = greatest(a.id, b.id))
  ORDER BY a.start_date, a.start_time NULLS LAST, a.title
  LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION public.get_event_duplicate_checks(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_event_duplicate_checks(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.decide_event_duplicate(p_topic_id uuid, p_event_id uuid, p_other_event_id uuid, p_decision text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_keep uuid; v_merge uuid;
BEGIN
  IF NOT can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF p_decision NOT IN ('same', 'different') THEN RAISE EXCEPTION 'Invalid decision'; END IF;
  IF (SELECT count(*) FROM events WHERE id IN (p_event_id, p_other_event_id) AND topic_id = p_topic_id) <> 2 THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  SELECT id INTO v_keep FROM events WHERE id IN (p_event_id, p_other_event_id) ORDER BY created_at, id LIMIT 1;
  v_merge := CASE WHEN v_keep = p_event_id THEN p_other_event_id ELSE p_event_id END;
  INSERT INTO event_duplicate_decisions (topic_id, event_id, other_event_id, decision, decided_by)
  VALUES (p_topic_id, v_keep, v_merge, p_decision, (select auth.uid()))
  ON CONFLICT (least(event_id, other_event_id), greatest(event_id, other_event_id))
  DO UPDATE SET decision = EXCLUDED.decision, decided_by = EXCLUDED.decided_by, event_id = EXCLUDED.event_id, other_event_id = EXCLUDED.other_event_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.decide_event_duplicate(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_event_duplicate(uuid, uuid, uuid, text) TO authenticated, service_role;