-- Tracked links: a named, tagged link belonging to one feed (e.g. printed QR codes).
CREATE TABLE public.feed_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  name text NOT NULL,
  tag text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT feed_links_tag_format CHECK (tag ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  CONSTRAINT feed_links_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  CONSTRAINT feed_links_topic_tag_key UNIQUE (topic_id, tag)
);
GRANT SELECT ON public.feed_links TO authenticated;
GRANT ALL ON public.feed_links TO service_role;
ALTER TABLE public.feed_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Feed managers can see their feed's links" ON public.feed_links
  FOR SELECT TO authenticated USING (public.can_manage_topic(topic_id));

-- One arrival per reader per link per London day. Written only by record_link_arrival;
-- read only by guarded functions (no app-role access, so no policies).
CREATE TABLE public.feed_link_arrivals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  link_id uuid NOT NULL REFERENCES public.feed_links(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  visitor_id text NOT NULL,
  arrival_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feed_link_arrivals_once_a_day UNIQUE (link_id, visitor_id, arrival_date)
);
CREATE INDEX feed_link_arrivals_topic_date_idx ON public.feed_link_arrivals (topic_id, arrival_date);
GRANT ALL ON public.feed_link_arrivals TO service_role;
ALTER TABLE public.feed_link_arrivals ENABLE ROW LEVEL SECURITY;

-- Reader write path: the tag must be registered on that feed, otherwise nothing is stored.
CREATE OR REPLACE FUNCTION public.record_link_arrival(p_feed text, p_tag text, p_visitor_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_slug text := lower(btrim(coalesce(p_feed, '')));
  v_tag text := lower(btrim(coalesce(p_tag, '')));
  v_topic uuid;
  v_link uuid;
BEGIN
  IF p_visitor_id IS NULL OR length(p_visitor_id) < 8 OR length(p_visitor_id) > 128
     OR p_visitor_id !~ '^[A-Za-z0-9_-]+$'
     OR v_tag !~ '^[a-z0-9][a-z0-9_-]{0,39}$'
     OR v_slug !~ '^[a-z0-9_-]{1,100}$' THEN
    RETURN;
  END IF;

  SELECT t.id INTO v_topic FROM topics t WHERE t.slug = v_slug;
  IF v_topic IS NULL THEN
    -- A renamed feed's old handle still counts for the same feed.
    SELECT h.topic_id INTO v_topic FROM topic_slug_history h WHERE h.old_slug = v_slug;
  END IF;
  IF v_topic IS NULL THEN RETURN; END IF;

  -- People who run the feed are not readers arriving by a link.
  IF (select auth.uid()) IS NOT NULL AND public.can_manage_topic(v_topic) THEN RETURN; END IF;

  SELECT l.id INTO v_link FROM feed_links l WHERE l.topic_id = v_topic AND l.tag = v_tag;
  IF v_link IS NULL THEN RETURN; END IF;

  INSERT INTO feed_link_arrivals (link_id, topic_id, visitor_id, arrival_date)
  VALUES (v_link, v_topic, p_visitor_id, public.london_today())
  ON CONFLICT (link_id, visitor_id, arrival_date) DO NOTHING;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_link_arrival(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_link_arrival(text, text, text) TO anon, authenticated, service_role;

-- First tracked link: the printed beer mats on the Eastbourne feed.
INSERT INTO public.feed_links (topic_id, name, tag)
SELECT id, 'Beer mats', 'beermat' FROM public.topics WHERE slug = 'eastbourne'
ON CONFLICT (topic_id, tag) DO NOTHING;