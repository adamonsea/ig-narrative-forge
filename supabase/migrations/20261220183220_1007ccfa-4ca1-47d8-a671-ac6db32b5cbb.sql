ALTER TABLE public.api_usage
  ADD COLUMN IF NOT EXISTS rung smallint,
  ADD COLUMN IF NOT EXISTS check_result text,
  ADD COLUMN IF NOT EXISTS failed_checks text[],
  ADD COLUMN IF NOT EXISTS kinds text[],
  ADD COLUMN IF NOT EXISTS item_ref text,
  ADD COLUMN IF NOT EXISTS escalated boolean,
  ADD COLUMN IF NOT EXISTS ladder_run text;
CREATE INDEX IF NOT EXISTS api_usage_ladder_idx ON public.api_usage (operation, created_at) WHERE check_result IS NOT NULL;

ALTER TABLE public.event_sources ADD COLUMN IF NOT EXISTS last_good_read jsonb;

-- Pass and fail per kind of item and model, for the ladder's learning rule.
CREATE OR REPLACE FUNCTION public.ai_ladder_stats(p_job text, p_days integer DEFAULT 28)
RETURNS TABLE(kind text, model text, passed bigint, failed bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT k, coalesce(u.model, ''),
         count(*) FILTER (WHERE u.check_result = 'pass'),
         count(*) FILTER (WHERE u.check_result IN ('fail', 'flagged', 'sample_mismatch'))
  FROM public.api_usage u, unnest(u.kinds) AS k
  WHERE u.operation = p_job AND u.check_result IS NOT NULL
    AND u.created_at >= now() - make_interval(days => greatest(1, least(p_days, 90)))
  GROUP BY 1, 2
$fn$;

-- Daily cost and results by job, rung and model.
CREATE OR REPLACE FUNCTION public.ai_ladder_daily(p_days integer DEFAULT 9)
RETURNS TABLE(day date, job text, rung smallint, model text, calls bigint, credits numeric, passed bigint, failed bigint, flagged bigint, errors bigint, samples bigint, mismatches bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT (created_at AT TIME ZONE 'Europe/London')::date, operation, rung, coalesce(model, ''),
         count(*), coalesce(sum(credits), 0),
         count(*) FILTER (WHERE check_result = 'pass'),
         count(*) FILTER (WHERE check_result = 'fail'),
         count(*) FILTER (WHERE check_result = 'flagged'),
         count(*) FILTER (WHERE check_result = 'error'),
         count(*) FILTER (WHERE check_result = 'sample'),
         count(*) FILTER (WHERE check_result = 'sample_mismatch')
  FROM public.api_usage
  WHERE rung IS NOT NULL AND created_at >= now() - make_interval(days => greatest(1, least(p_days, 40)))
  GROUP BY 1, 2, 3, 4
$fn$;

-- Daily items per job: how many went through the ladder, how many climbed, how many were accepted with a flag at the top.
CREATE OR REPLACE FUNCTION public.ai_ladder_items_daily(p_days integer DEFAULT 9)
RETURNS TABLE(day date, job text, items bigint, climbed bigint, flagged bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT (created_at AT TIME ZONE 'Europe/London')::date, operation,
         count(DISTINCT ladder_run),
         count(DISTINCT ladder_run) FILTER (WHERE escalated),
         count(*) FILTER (WHERE check_result = 'flagged')
  FROM public.api_usage
  WHERE ladder_run IS NOT NULL AND created_at >= now() - make_interval(days => greatest(1, least(p_days, 40)))
  GROUP BY 1, 2
$fn$;

-- Top-rung check reads made in the last 7 days, for the weekly cap.
CREATE OR REPLACE FUNCTION public.ai_ladder_samples_week(p_job text)
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT count(*) FROM public.api_usage
  WHERE operation = p_job AND check_result = 'sample' AND created_at >= now() - interval '7 days'
$fn$;

REVOKE ALL ON FUNCTION public.ai_ladder_stats(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ai_ladder_daily(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ai_ladder_items_daily(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ai_ladder_samples_week(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_ladder_stats(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_ladder_daily(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_ladder_items_daily(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_ladder_samples_week(text) TO service_role;