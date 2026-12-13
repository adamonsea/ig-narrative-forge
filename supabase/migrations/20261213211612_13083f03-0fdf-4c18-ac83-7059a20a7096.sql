ALTER TABLE public.manual_gathers ADD COLUMN source_id uuid, ADD COLUMN source_kind text NOT NULL DEFAULT 'news' CHECK (source_kind IN ('news', 'events'));

CREATE OR REPLACE FUNCTION public.enqueue_manual_gather(p_topic_id uuid, p_source_id uuid, p_source_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.manual_gathers;
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF p_source_kind NOT IN ('news', 'events') OR p_source_kind IS NULL THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.topics WHERE id = p_topic_id AND NOT coalesce(is_archived, false) AND is_active) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unavailable');
  END IF;
  IF p_source_id IS NOT NULL THEN
    IF p_source_kind = 'news' AND NOT EXISTS (SELECT 1 FROM public.topic_sources ts JOIN public.content_sources cs ON cs.id = ts.source_id WHERE ts.topic_id = p_topic_id AND ts.source_id = p_source_id AND ts.is_active AND cs.is_active) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    ELSIF p_source_kind = 'events' AND NOT EXISTS (SELECT 1 FROM public.event_sources WHERE topic_id = p_topic_id AND id = p_source_id AND is_active) THEN
      RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
    END IF;
  ELSIF p_source_kind <> 'news' THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  -- Serialise even the first request, before a manual_gathers row exists.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_topic_id::text, 0));
  SELECT * INTO m FROM public.manual_gathers WHERE topic_id = p_topic_id FOR UPDATE;
  IF FOUND AND (m.status IN ('queued', 'running') OR m.requested_at + public.manual_gather_cooldown() > now()) THEN
    RETURN jsonb_build_object('ok', false, 'reason', CASE WHEN m.status IN ('queued', 'running') THEN 'gathering' ELSE 'cooldown' END, 'cooldown_until', m.requested_at + public.manual_gather_cooldown());
  END IF;
  INSERT INTO public.manual_gathers (topic_id, source_id, source_kind, requested_by, requested_at, status, started_at, finished_at, stories_found, updated_at)
  VALUES (p_topic_id, p_source_id, p_source_kind, (select auth.uid()), now(), 'queued', NULL, NULL, NULL, now())
  ON CONFLICT (topic_id) DO UPDATE SET source_id = EXCLUDED.source_id, source_kind = EXCLUDED.source_kind, requested_by = EXCLUDED.requested_by, requested_at = now(), status = 'queued', started_at = NULL, finished_at = NULL, stories_found = NULL, updated_at = now();
  RETURN jsonb_build_object('ok', true, 'cooldown_until', now() + public.manual_gather_cooldown());
END $$;
REVOKE ALL ON FUNCTION public.enqueue_manual_gather(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_manual_gather(uuid, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.request_manual_gather(p_topic_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  RETURN public.enqueue_manual_gather(p_topic_id, NULL, 'news');
END $$;
CREATE OR REPLACE FUNCTION public.request_manual_source_gather(p_topic_id uuid, p_source_id uuid, p_source_kind text DEFAULT 'news')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) OR p_source_id IS NULL THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  RETURN public.enqueue_manual_gather(p_topic_id, p_source_id, p_source_kind);
END $$;
REVOKE ALL ON FUNCTION public.request_manual_source_gather(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_manual_source_gather(uuid, uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_gather_status(p_topic_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.manual_gathers; v_next timestamptz; v_auto boolean; v_last timestamptz; v_event_last timestamptz;
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO m FROM public.manual_gathers WHERE topic_id = p_topic_id;
  SELECT s.next_run_at, s.is_active INTO v_next, v_auto FROM public.topic_automation_settings s WHERE s.topic_id = p_topic_id LIMIT 1;
  SELECT max(cs.last_scraped_at) INTO v_last FROM public.topic_sources ts JOIN public.content_sources cs ON cs.id = ts.source_id WHERE ts.topic_id = p_topic_id AND ts.is_active;
  SELECT max(last_checked_at) INTO v_event_last FROM public.event_sources WHERE topic_id = p_topic_id AND is_active;
  RETURN jsonb_build_object('status', m.status, 'source_id', m.source_id, 'source_kind', m.source_kind, 'requested_at', m.requested_at, 'finished_at', m.finished_at, 'stories_found', m.stories_found,
    'cooldown_until', CASE WHEN m.requested_at IS NULL THEN NULL ELSE m.requested_at + public.manual_gather_cooldown() END,
    'last_gathered_at', GREATEST(v_last, v_event_last, CASE WHEN m.status = 'done' THEN m.finished_at END),
    'next_auto_at', CASE WHEN coalesce(v_auto, false) THEN v_next ELSE NULL END, 'now', now());
END $$;