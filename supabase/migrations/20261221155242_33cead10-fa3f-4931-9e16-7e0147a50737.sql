ALTER TABLE public.topics ADD COLUMN IF NOT EXISTS social_sources_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.api_usage ADD COLUMN IF NOT EXISTS quota_units integer;

CREATE TABLE public.social_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('youtube','bluesky')),
  account_id text NOT NULL,
  account_name text NOT NULL,
  handle text,
  url text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  quiet_reads integer NOT NULL DEFAULT 0,
  last_new_at timestamptz,
  next_check_after timestamptz,
  last_checked_at timestamptz,
  failed_reads integer NOT NULL DEFAULT 0,
  last_error text,
  added_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_id, platform, account_id)
);
GRANT SELECT ON public.social_sources TO authenticated;
GRANT ALL ON public.social_sources TO service_role;
ALTER TABLE public.social_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Feed managers read their social sources" ON public.social_sources
  FOR SELECT TO authenticated USING (public.can_manage_topic(topic_id));

CREATE TABLE public.social_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES public.social_sources(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('youtube','bluesky')),
  external_id text NOT NULL,
  account_id text NOT NULL,
  account_name text NOT NULL,
  title text NOT NULL,
  url text NOT NULL,
  thumbnail_url text,
  published_at timestamptz NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  linked_url text,
  status text NOT NULL DEFAULT 'pool' CHECK (status IN ('pool','approved','skipped','expired')),
  decided_at timestamptz,
  refreshed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_id, platform, external_id)
);
CREATE INDEX social_items_feed_status_idx ON public.social_items (topic_id, status, published_at DESC);
CREATE INDEX social_items_source_idx ON public.social_items (source_id);
GRANT SELECT ON public.social_items TO authenticated;
GRANT ALL ON public.social_items TO service_role;
ALTER TABLE public.social_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Feed managers read their social items" ON public.social_items
  FOR SELECT TO authenticated USING (public.can_manage_topic(topic_id));

CREATE TRIGGER social_sources_updated_at BEFORE UPDATE ON public.social_sources
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER social_items_updated_at BEFORE UPDATE ON public.social_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Owner decision on one item: approve, skip, or back to the pool. Expired items stay expired.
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
  UPDATE public.social_items SET status = p_status, decided_at = now()
    WHERE id = p_item_id AND status <> 'expired';
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.set_social_item_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_social_item_status(uuid, text) TO authenticated, service_role;

-- Archive or restore one followed account, for that feed only.
CREATE OR REPLACE FUNCTION public.set_social_source_active(p_source_id uuid, p_active boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_topic uuid;
BEGIN
  SELECT topic_id INTO v_topic FROM public.social_sources WHERE id = p_source_id;
  IF v_topic IS NULL OR NOT public.can_manage_topic(v_topic) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.social_sources SET is_active = p_active WHERE id = p_source_id;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.set_social_source_active(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_social_source_active(uuid, boolean) TO authenticated, service_role;

-- What readers may see: approved items from the last 7 days, on public live feeds with the switch on
-- (or the feed's own manager previewing it).
CREATE OR REPLACE FUNCTION public.get_topic_social_items(p_topic_id uuid)
RETURNS TABLE (id uuid, platform text, external_id text, account_name text, title text, url text, thumbnail_url text, published_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT i.id, i.platform, i.external_id, i.account_name, i.title, i.url, i.thumbnail_url, i.published_at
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

SELECT cron.schedule('social-gather-sweep', '20 2,6,18 * * *',
  $$SELECT net.http_post(url:='https://fpoywkjgdapgjtdeooak.supabase.co/functions/v1/social-gather', headers:=jsonb_build_object('Content-Type','application/json','x-sync-secret',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'search_sync_secret')), body:='{"action":"sweep"}'::jsonb, timeout_milliseconds:=120000) as request_id;$$);