DROP POLICY IF EXISTS "Feed managers read their social sources" ON public.social_sources;
DROP POLICY IF EXISTS "Feed managers read their social items" ON public.social_items;
REVOKE ALL ON public.social_sources FROM authenticated, anon;
REVOKE ALL ON public.social_items FROM authenticated, anon;

-- The owner's view of one feed's social sources: the switch, followed accounts, and items waiting or in the feed.
CREATE OR REPLACE FUNCTION public.get_topic_social(p_topic_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.can_manage_topic(p_topic_id) THEN
    IF coalesce((SELECT auth.role()), '') <> 'service_role' THEN RETURN NULL; END IF;
  END IF;
  RETURN jsonb_build_object(
    'enabled', (SELECT t.social_sources_enabled FROM public.topics t WHERE t.id = p_topic_id),
    'sources', coalesce((SELECT jsonb_agg(to_jsonb(s) - 'added_by' ORDER BY s.account_name)
                FROM public.social_sources s WHERE s.topic_id = p_topic_id), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'topic_id', i.topic_id, 'source_id', i.source_id, 'platform', i.platform,
                  'external_id', i.external_id, 'account_name', i.account_name, 'title', i.title, 'url', i.url, 'thumbnail_url', i.thumbnail_url,
                  'published_at', i.published_at, 'status', i.status) ORDER BY i.published_at DESC)
                FROM public.social_items i WHERE i.topic_id = p_topic_id AND i.status IN ('pool','approved')
                  AND i.published_at > now() - interval '7 days'), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.get_topic_social(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_social(uuid) TO authenticated, service_role;