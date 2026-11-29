ALTER TABLE public.topic_engagement_metrics DROP CONSTRAINT topic_engagement_metrics_metric_type_check;
ALTER TABLE public.topic_engagement_metrics ADD CONSTRAINT topic_engagement_metrics_metric_type_check CHECK (metric_type IN ('notification_enabled', 'pwa_installed', 'pwa_install_clicked', 'pwa_ios_instructions_viewed', 'pwa_dismissed', 'pwa_shown', 'pwa_launch'));

CREATE OR REPLACE FUNCTION public.topic_home_screen_stats(p_topic_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH metrics AS (
    SELECT regexp_replace(m.visitor_id, '^[a-z]+_', '') AS vid,
           m.metric_type,
           (m.created_at AT TIME ZONE 'Europe/London')::date AS day
    FROM public.topic_engagement_metrics m
    WHERE m.topic_id = p_topic_id
      AND m.metric_type IN ('pwa_installed', 'pwa_launch', 'pwa_shown', 'pwa_install_clicked')
      AND NOT public.is_test_visitor(m.visitor_id)
      AND regexp_replace(m.visitor_id, '^[a-z]+_', '') NOT IN (
        SELECT e.vid FROM public.topic_excluded_visitors(p_topic_id) e
      )
  ), engaged AS (
    SELECT DISTINCT e.vid FROM public.topic_engagement(p_topic_id, DATE '2000-01-01') e
  ), installs AS (
    SELECT m.vid, MIN(m.day) AS first_day
    FROM metrics m
    WHERE m.metric_type IN ('pwa_installed', 'pwa_launch')
      AND EXISTS (SELECT 1 FROM engaged e WHERE e.vid = m.vid)
    GROUP BY m.vid
  )
  SELECT jsonb_build_object(
    'total', (SELECT COUNT(*) FROM installs),
    'week', (SELECT COUNT(*) FROM installs WHERE first_day >= public.london_today() - 6),
    'shown', (SELECT COUNT(DISTINCT m.vid) FROM metrics m WHERE m.metric_type = 'pwa_shown'),
    'clicked', (SELECT COUNT(DISTINCT m.vid) FROM metrics m WHERE m.metric_type = 'pwa_install_clicked')
  );
$function$;
REVOKE ALL ON FUNCTION public.topic_home_screen_stats(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.topic_home_screen_stats(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.get_topic_home_screen_stats(p_topic_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.can_view_topic_stats(p_topic_id) THEN RETURN NULL; END IF;
  RETURN public.topic_home_screen_stats(p_topic_id);
END;
$function$;
REVOKE ALL ON FUNCTION public.get_topic_home_screen_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_topic_home_screen_stats(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_topic_install_count(p_topic_id uuid)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT (public.topic_home_screen_stats(p_topic_id) ->> 'total')::bigint;
$function$;
GRANT EXECUTE ON FUNCTION public.get_topic_install_count(uuid) TO anon, authenticated;