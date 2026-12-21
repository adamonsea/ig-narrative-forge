ALTER TABLE public.topic_sources
  ADD COLUMN IF NOT EXISTS quiet_reads integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_new_at timestamptz,
  ADD COLUMN IF NOT EXISTS next_check_after timestamptz;
ALTER TABLE public.event_sources
  ADD COLUMN IF NOT EXISTS quiet_reads integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_new_at timestamptz;

UPDATE public.topic_sources ts SET last_new_at = x.at
FROM (SELECT topic_id, source_id, max(created_at) at FROM public.topic_articles WHERE source_id IS NOT NULL GROUP BY 1, 2) x
WHERE x.topic_id = ts.topic_id AND x.source_id = ts.source_id AND ts.last_new_at IS NULL;
UPDATE public.event_sources es SET last_new_at = x.at
FROM (SELECT event_source_id, max(created_at) at FROM public.events WHERE event_source_id IS NOT NULL GROUP BY 1) x
WHERE x.event_source_id = es.id AND es.last_new_at IS NULL;

CREATE TABLE IF NOT EXISTS public.source_page_reads (
  topic_id uuid NOT NULL,
  url text NOT NULL,
  source_id uuid,
  outcome text NOT NULL CHECK (outcome IN ('kept', 'dropped', 'unreadable')),
  tries smallint NOT NULL DEFAULT 1,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (topic_id, url)
);
REVOKE ALL ON public.source_page_reads FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.source_page_reads TO service_role;
ALTER TABLE public.source_page_reads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role manages page reads" ON public.source_page_reads FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE INDEX IF NOT EXISTS source_page_reads_read_at_idx ON public.source_page_reads (read_at);

CREATE OR REPLACE FUNCTION public.get_topic_source_checks(p_topic_id uuid)
RETURNS TABLE(kind text, source_id uuid, quiet_reads integer, last_new_at timestamptz, next_check_after timestamptz, listing boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT 'news'::text, ts.source_id, ts.quiet_reads, ts.last_new_at, ts.next_check_after, false
    FROM public.topic_sources ts WHERE ts.topic_id = p_topic_id
    UNION ALL
    SELECT 'events'::text, es.id, es.quiet_reads, es.last_new_at, es.next_check_after, coalesce(es.last_event_count, 0) > 0
    FROM public.event_sources es WHERE es.topic_id = p_topic_id;
END;
$$;
REVOKE ALL ON FUNCTION public.get_topic_source_checks(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_source_checks(uuid) TO authenticated, service_role;