CREATE TABLE public.social_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  platform text NOT NULL,
  url text NOT NULL,
  external_id text NOT NULL,
  kind text NOT NULL DEFAULT 'post',
  headline text NOT NULL,
  posted_by text NOT NULL,
  yt_title text,
  yt_thumbnail_url text,
  show_until timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'live',
  added_by uuid,
  added_at timestamptz NOT NULL DEFAULT now(),
  last_checked_at timestamptz,
  reported_at timestamptz,
  report_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_links_platform_check CHECK (platform IN ('facebook','instagram','youtube')),
  CONSTRAINT social_links_kind_check CHECK (kind IN ('post','video','reel')),
  CONSTRAINT social_links_status_check CHECK (status IN ('live','removed')),
  CONSTRAINT social_links_headline_check CHECK (char_length(headline) BETWEEN 1 AND 120),
  CONSTRAINT social_links_posted_by_check CHECK (char_length(posted_by) BETWEEN 1 AND 80),
  CONSTRAINT social_links_unique UNIQUE (topic_id, platform, external_id)
);
CREATE INDEX social_links_live_idx ON public.social_links (topic_id, status, show_until);

GRANT ALL ON public.social_links TO service_role;
ALTER TABLE public.social_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role manages social links" ON public.social_links FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TRIGGER update_social_links_updated_at BEFORE UPDATE ON public.social_links
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Reader feed: live, unexpired links on a public live feed with social sources on (or the feed's own manager).
CREATE OR REPLACE FUNCTION public.get_topic_social_links(p_topic_id uuid)
RETURNS TABLE(id uuid, platform text, url text, external_id text, kind text, headline text, posted_by text, yt_title text, yt_thumbnail_url text, added_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT l.id, l.platform, l.url, l.external_id, l.kind, l.headline, l.posted_by, l.yt_title, l.yt_thumbnail_url, l.added_at
  FROM public.social_links l
  JOIN public.topics t ON t.id = l.topic_id
  WHERE l.topic_id = p_topic_id
    AND t.social_sources_enabled
    AND l.status = 'live'
    AND l.show_until > now()
    AND ((coalesce(t.is_public, false) AND coalesce(t.is_active, true) AND NOT coalesce(t.is_archived, false))
         OR ((SELECT auth.uid()) IS NOT NULL AND public.can_manage_topic(p_topic_id)))
  ORDER BY l.added_at DESC, l.id
  LIMIT 30
$$;

-- Desk: the feed's live links with their end date and any reader report. Null to anyone who doesn't manage the feed.
CREATE OR REPLACE FUNCTION public.get_topic_social_links_desk(p_topic_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'enabled', coalesce((SELECT t.social_sources_enabled FROM public.topics t WHERE t.id = p_topic_id), false),
    'links', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', l.id, 'platform', l.platform, 'url', l.url, 'external_id', l.external_id, 'kind', l.kind,
        'headline', l.headline, 'posted_by', l.posted_by, 'yt_thumbnail_url', l.yt_thumbnail_url, 'show_until', l.show_until,
        'added_at', l.added_at, 'reported_at', l.reported_at) ORDER BY l.added_at DESC, l.id)
      FROM public.social_links l WHERE l.topic_id = p_topic_id AND l.status = 'live' AND l.show_until > now()), '[]'::jsonb));
END $$;

-- Owner action: remove a link from the feed, or keep a reported one.
CREATE OR REPLACE FUNCTION public.set_social_link_status(p_link_id uuid, p_action text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_topic uuid;
BEGIN
  SELECT topic_id INTO v_topic FROM public.social_links WHERE id = p_link_id;
  IF v_topic IS NULL OR NOT public.can_manage_topic(v_topic) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'remove' THEN
    -- Nothing from YouTube is kept once a link leaves the feed.
    UPDATE public.social_links SET status = 'removed', yt_title = NULL, yt_thumbnail_url = NULL WHERE id = p_link_id;
  ELSIF p_action = 'keep' THEN
    UPDATE public.social_links SET reported_at = NULL WHERE id = p_link_id AND status = 'live';
  ELSE
    RAISE EXCEPTION 'unknown action' USING ERRCODE = '22023';
  END IF;
  RETURN FOUND;
END $$;

-- Reader report: alerts the owner on the Desk, never hides by itself.
CREATE OR REPLACE FUNCTION public.report_social_link(p_link_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  -- Guard: only a live, unexpired link on a public, live feed with social sources on can be reported.
  UPDATE public.social_links l
     SET reported_at = coalesce(l.reported_at, now()), report_count = least(l.report_count + 1, 100000)
    FROM public.topics t
   WHERE l.id = p_link_id AND t.id = l.topic_id AND l.status = 'live' AND l.show_until > now()
     AND t.social_sources_enabled AND coalesce(t.is_public, false) AND coalesce(t.is_active, true) AND NOT coalesce(t.is_archived, false);
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.get_topic_social_links(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_topic_social_links_desk(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_social_link_status(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.report_social_link(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_topic_social_links(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_social_link(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_topic_social_links_desk(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_social_link_status(uuid, text) TO authenticated, service_role;