ALTER TABLE public.social_items
  ADD COLUMN IF NOT EXISTS account_handle text,
  ADD COLUMN IF NOT EXISTS reported_at timestamptz,
  ADD COLUMN IF NOT EXISTS report_count integer NOT NULL DEFAULT 0;

DROP FUNCTION IF EXISTS public.get_topic_social_items(uuid);
CREATE FUNCTION public.get_topic_social_items(p_topic_id uuid)
RETURNS TABLE (id uuid, platform text, external_id text, account_name text, title text, url text, thumbnail_url text, published_at timestamptz, account_handle text, linked_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT i.id, i.platform, i.external_id, i.account_name, i.title, i.url, i.thumbnail_url, i.published_at, i.account_handle, i.linked_url
  FROM public.social_items i
  JOIN public.topics t ON t.id = i.topic_id
  JOIN public.social_sources s ON s.id = i.source_id
  WHERE i.topic_id = p_topic_id
    AND t.social_sources_enabled
    AND i.status = 'approved'
    AND s.is_active
    AND i.published_at > now() - interval '7 days'
    AND ((coalesce(t.is_public, false) AND coalesce(t.is_active, true) AND NOT coalesce(t.is_archived, false))
         OR ((SELECT auth.uid()) IS NOT NULL AND public.can_manage_topic(p_topic_id)))
  ORDER BY i.published_at DESC, i.id
  LIMIT 30
$$;
REVOKE ALL ON FUNCTION public.get_topic_social_items(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_topic_social_items(uuid) TO anon, authenticated, service_role;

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
                  'published_at', i.published_at, 'status', i.status, 'account_handle', i.account_handle, 'linked_url', i.linked_url,
                  'reported_at', i.reported_at) ORDER BY i.published_at DESC)
                FROM public.social_items i WHERE i.topic_id = p_topic_id AND i.status IN ('pool','approved')
                  AND i.published_at > now() - interval '7 days'), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.get_topic_social(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_social(uuid) TO authenticated, service_role;

-- Owner decision on one item. Keeping (approving) a reported item clears its report.
CREATE OR REPLACE FUNCTION public.set_social_item_status(p_item_id uuid, p_status text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_topic uuid;
BEGIN
  SELECT topic_id INTO v_topic FROM public.social_items WHERE id = p_item_id;
  IF v_topic IS NULL OR NOT public.can_manage_topic(v_topic) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('pool','approved','skipped') THEN
    RAISE EXCEPTION 'unknown status' USING ERRCODE = '22023';
  END IF;
  UPDATE public.social_items SET status = p_status, decided_at = now(),
      reported_at = CASE WHEN p_status = 'approved' THEN NULL ELSE reported_at END
    WHERE id = p_item_id AND status <> 'expired';
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.set_social_item_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_social_item_status(uuid, text) TO authenticated, service_role;

-- A reader's report: flags an item that is showing on a public feed for its owner. It never hides anything.
CREATE OR REPLACE FUNCTION public.report_social_item(p_item_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  -- Guard: only an approved item on a public, live feed with social sources on can be reported.
  UPDATE public.social_items i
     SET reported_at = coalesce(i.reported_at, now()), report_count = least(i.report_count + 1, 100000)
    FROM public.topics t
   WHERE i.id = p_item_id AND t.id = i.topic_id AND i.status = 'approved'
     AND t.social_sources_enabled AND coalesce(t.is_public, false) AND coalesce(t.is_active, true) AND NOT coalesce(t.is_archived, false);
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.report_social_item(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_social_item(uuid) TO anon, authenticated, service_role;

SELECT cron.schedule('social-post-check', '40 * * * *',
  $$SELECT net.http_post(url:='https://curatr.pro/api/public/social-sweep', headers:=jsonb_build_object('Content-Type','application/json','x-sync-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'search_sync_secret')), body:='{"action":"check"}'::jsonb, timeout_milliseconds:=60000) as request_id;$$);