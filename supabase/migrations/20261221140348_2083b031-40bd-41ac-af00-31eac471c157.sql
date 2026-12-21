-- 1. Feed source list: owners, admins and jobs only
CREATE OR REPLACE FUNCTION public.get_topic_sources(p_topic_id uuid)
 RETURNS TABLE(source_id uuid, source_name text, feed_url text, canonical_domain text, is_active boolean, source_type text, credibility_score integer, success_rate numeric, articles_scraped integer, last_scraped_at timestamp with time zone, scraping_method text, scrape_frequency_hours integer, source_config jsonb, last_failure_reason text, consecutive_failures integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.can_manage_topic(p_topic_id) OR public.is_internal_or_admin() OR auth.role() = 'service_role') THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    ts.source_id,
    csb.source_name,
    COALESCE(
      ts.source_config->>'feed_url',
      csb.feed_url,
      'https://' || csb.canonical_domain
    ) as feed_url,
    csb.canonical_domain,
    ts.is_active,
    csb.source_type,
    csb.credibility_score,
    csb.success_rate,
    csb.articles_scraped,
    csb.last_scraped_at,
    csb.scraping_method,
    csb.scrape_frequency_hours,
    ts.source_config,
    csb.last_failure_reason,
    csb.consecutive_failures
  FROM topic_sources ts
  JOIN content_sources csb ON csb.id = ts.source_id
  WHERE ts.topic_id = p_topic_id
  ORDER BY csb.source_name;
END;
$function$;

-- 2. Feeds using a source: only feeds the caller can manage (admins and jobs see all)
CREATE OR REPLACE FUNCTION public.get_source_topics(p_source_id uuid)
 RETURNS TABLE(topic_id uuid, topic_name text, topic_type text, region text, is_active boolean, source_config jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_all boolean := public.is_internal_or_admin() OR auth.role() = 'service_role';
BEGIN
  IF NOT v_all AND auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    t.id as topic_id,
    t.name as topic_name,
    t.topic_type,
    t.region,
    ts.is_active,
    ts.source_config
  FROM topic_sources ts
  JOIN topics t ON t.id = ts.topic_id
  WHERE ts.source_id = p_source_id
    AND ts.is_active = true
    AND (v_all OR public.can_manage_topic(t.id))
  ORDER BY t.name;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_topic_sources(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_source_topics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_sources(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_source_topics(uuid) TO authenticated, service_role;

-- 3. Reader leaderboard: public feeds only, initials only
CREATE OR REPLACE FUNCTION public.get_subscriber_leaderboard(p_topic_id uuid)
 RETURNS TABLE(display_name text, total_swipes integer, like_count integer, best_streak integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    COALESCE(upper(left(NULLIF(split_part(s.email, '@', 1), ''), 1)) || '.', '***') AS display_name,
    s.total_swipes,
    s.like_count,
    s.best_streak
  FROM public.subscriber_scores s
  WHERE s.topic_id = p_topic_id
    AND EXISTS (
      SELECT 1 FROM public.topics t
      WHERE t.id = p_topic_id AND t.is_public = true AND t.is_active = true
        AND COALESCE(t.is_archived, false) = false)
  ORDER BY s.total_swipes DESC
  LIMIT 10;
$function$;

-- 4. Low: answer only for a public, active feed or story, or its manager
CREATE OR REPLACE FUNCTION public.get_story_swipe_stats(p_story_id uuid)
 RETURNS TABLE(like_count bigint, discard_count bigint, total_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_topic uuid;
  v_live boolean;
BEGIN
  SELECT COALESCE(ta.topic_id, a.topic_id),
         (s.is_published = true AND s.status IN ('ready','published'))
    INTO v_topic, v_live
  FROM stories s
  LEFT JOIN topic_articles ta ON ta.id = s.topic_article_id
  LEFT JOIN articles a ON a.id = s.article_id
  WHERE s.id = p_story_id;

  IF v_topic IS NULL THEN RETURN; END IF;
  IF NOT (
    (COALESCE(v_live, false) AND EXISTS (
      SELECT 1 FROM topics t
      WHERE t.id = v_topic AND t.is_public = true AND t.is_active = true
        AND COALESCE(t.is_archived, false) = false))
    OR public.can_manage_topic(v_topic)
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    COUNT(*) FILTER (WHERE swipe_type = 'like') as like_count,
    COUNT(*) FILTER (WHERE swipe_type = 'discard') as discard_count,
    COUNT(*) as total_count
  FROM story_swipes
  WHERE story_id = p_story_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.topic_has_active_signups(p_topic_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN EXISTS (
      SELECT 1 FROM public.topics t
      WHERE t.id = p_topic_id AND t.is_public = true AND t.is_active = true
        AND COALESCE(t.is_archived, false) = false)
    OR public.can_manage_topic(p_topic_id)
  THEN EXISTS (
    SELECT 1 FROM public.topic_newsletter_signups
    WHERE topic_id = p_topic_id AND is_active = true)
  END;
$function$;

CREATE OR REPLACE FUNCTION public.get_topic_install_count(p_topic_id uuid)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN EXISTS (
      SELECT 1 FROM public.topics t
      WHERE t.id = p_topic_id AND t.is_public = true AND t.is_active = true
        AND COALESCE(t.is_archived, false) = false)
    OR public.can_manage_topic(p_topic_id)
  THEN (public.topic_home_screen_stats(p_topic_id) ->> 'total')::bigint
  END;
$function$;