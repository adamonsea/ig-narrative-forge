CREATE TABLE public.manual_gathers (
  topic_id uuid PRIMARY KEY REFERENCES public.topics(id) ON DELETE CASCADE,
  requested_by uuid,
  requested_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'queued',
  stories_found integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.manual_gathers TO service_role;
ALTER TABLE public.manual_gathers ENABLE ROW LEVEL SECURITY;
-- No client policies: owners read and write only through the guarded functions below.

CREATE OR REPLACE FUNCTION public.manual_gather_cooldown() RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT interval '20 minutes' $$;

CREATE OR REPLACE FUNCTION public.get_gather_status(p_topic_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.manual_gathers; v_next timestamptz; v_auto boolean; v_last timestamptz;
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO m FROM public.manual_gathers WHERE topic_id = p_topic_id;
  SELECT s.next_run_at, s.is_active INTO v_next, v_auto FROM public.topic_automation_settings s WHERE s.topic_id = p_topic_id LIMIT 1;
  SELECT max(cs.last_scraped_at) INTO v_last FROM public.topic_sources ts JOIN public.content_sources cs ON cs.id = ts.source_id
    WHERE ts.topic_id = p_topic_id AND ts.is_active;
  RETURN jsonb_build_object(
    'status', m.status, 'requested_at', m.requested_at, 'finished_at', m.finished_at, 'stories_found', m.stories_found,
    'cooldown_until', CASE WHEN m.requested_at IS NULL THEN NULL ELSE m.requested_at + public.manual_gather_cooldown() END,
    'last_gathered_at', GREATEST(v_last, m.finished_at),
    'next_auto_at', CASE WHEN coalesce(v_auto, false) THEN v_next ELSE NULL END,
    'now', now());
END $$;

CREATE OR REPLACE FUNCTION public.request_manual_gather(p_topic_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.manual_gathers;
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.topics WHERE id = p_topic_id AND (is_archived OR NOT is_active)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unavailable');
  END IF;
  SELECT * INTO m FROM public.manual_gathers WHERE topic_id = p_topic_id FOR UPDATE;
  IF FOUND AND m.requested_at + public.manual_gather_cooldown() > now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'cooldown', 'cooldown_until', m.requested_at + public.manual_gather_cooldown());
  END IF;
  INSERT INTO public.manual_gathers (topic_id, requested_by, requested_at, status, started_at, finished_at, stories_found, updated_at)
  VALUES (p_topic_id, (select auth.uid()), now(), 'queued', NULL, NULL, NULL, now())
  ON CONFLICT (topic_id) DO UPDATE SET requested_by = EXCLUDED.requested_by, requested_at = now(), status = 'queued',
    started_at = NULL, finished_at = NULL, stories_found = NULL, updated_at = now();
  RETURN jsonb_build_object('ok', true, 'cooldown_until', now() + public.manual_gather_cooldown());
END $$;

-- System only: take a waiting request (one feed, or any waiting longer than p_min_wait), oldest first.
CREATE OR REPLACE FUNCTION public.claim_manual_gathers(p_topic_id uuid DEFAULT NULL, p_min_wait interval DEFAULT interval '0', p_limit int DEFAULT 5)
RETURNS SETOF uuid LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.manual_gathers g SET status = 'running', started_at = now(), updated_at = now()
  FROM (SELECT topic_id FROM public.manual_gathers
        WHERE (status = 'queued' OR (status = 'running' AND started_at < now() - interval '10 minutes'))
          AND (p_topic_id IS NULL OR topic_id = p_topic_id)
          AND requested_at <= now() - p_min_wait
        ORDER BY requested_at LIMIT p_limit FOR UPDATE SKIP LOCKED) w
  WHERE g.topic_id = w.topic_id RETURNING g.topic_id
$$;

CREATE OR REPLACE FUNCTION public.finish_manual_gather(p_topic_id uuid, p_ok boolean, p_stories int)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.manual_gathers SET status = CASE WHEN p_ok THEN 'done' ELSE 'failed' END,
    finished_at = now(), stories_found = p_stories, updated_at = now()
  WHERE topic_id = p_topic_id AND status = 'running'
$$;

REVOKE ALL ON FUNCTION public.get_gather_status(uuid), public.request_manual_gather(uuid),
  public.claim_manual_gathers(uuid, interval, int), public.finish_manual_gather(uuid, boolean, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_gather_status(uuid), public.request_manual_gather(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.claim_manual_gathers(uuid, interval, int), public.finish_manual_gather(uuid, boolean, int) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.claim_manual_gathers(uuid, interval, int), public.finish_manual_gather(uuid, boolean, int) TO service_role;