CREATE TABLE public.topic_event_clusters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  name text NOT NULL,
  tags text[] NOT NULL,
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','active','dismissed')),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_id, name)
);
CREATE INDEX topic_event_clusters_tags ON public.topic_event_clusters USING gin (tags);
GRANT ALL ON public.topic_event_clusters TO service_role;
ALTER TABLE public.topic_event_clusters ENABLE ROW LEVEL SECURITY;

-- Owner/team reads: clusters with their live upcoming-event counts
CREATE OR REPLACE FUNCTION public.get_topic_event_clusters(p_topic_id uuid)
RETURNS TABLE (id uuid, name text, tags text[], status text, upcoming integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
  SELECT c.id, c.name, c.tags, c.status,
    (SELECT count(*)::int FROM public.events e
      WHERE e.topic_id = c.topic_id AND e.tags && c.tags
        AND e.start_date >= public.london_today() AND e.status IN ('published','pending'))
  FROM public.topic_event_clusters c WHERE c.topic_id = p_topic_id
  ORDER BY c.status, c.name;
END $$;

-- Owner/team decisions: Feature (active), Dismiss (dismissed), and undo from Settings
CREATE OR REPLACE FUNCTION public.set_event_cluster_status(p_cluster_id uuid, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t uuid;
BEGIN
  IF p_status NOT IN ('active','dismissed') THEN RAISE EXCEPTION 'bad status'; END IF;
  SELECT topic_id INTO t FROM public.topic_event_clusters WHERE id = p_cluster_id;
  IF t IS NULL OR NOT public.can_manage_topic(t) THEN RAISE EXCEPTION 'not allowed'; END IF;
  UPDATE public.topic_event_clusters SET status = p_status, decided_at = now(), updated_at = now() WHERE id = p_cluster_id;
END $$;

REVOKE ALL ON FUNCTION public.get_topic_event_clusters(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.set_event_cluster_status(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_event_clusters(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_event_cluster_status(uuid, text) TO authenticated;