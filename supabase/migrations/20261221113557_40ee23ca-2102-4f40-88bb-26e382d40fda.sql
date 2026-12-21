ALTER TABLE public.api_usage ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS api_usage_source_created_idx ON public.api_usage (source_id, created_at) WHERE source_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ai_spend_daily(p_days integer DEFAULT 9)
 RETURNS TABLE(day date, job text, provider text, model text, calls bigint, refused bigint, failed bigint, credits numeric, usd numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (created_at AT TIME ZONE 'Europe/London')::date, operation, service_name, coalesce(model, ''),
         count(*), count(*) FILTER (WHERE outcome = 'refused'), count(*) FILTER (WHERE outcome = 'failed'),
         coalesce(sum(credits), 0), coalesce(sum(cost_usd), 0)
  FROM public.api_usage
  WHERE created_at >= now() - make_interval(days => greatest(1, least(p_days, 40)))
    AND (outcome IS NOT NULL OR cost_usd > 0)
    AND NOT is_test
  GROUP BY 1, 2, 3, 4
$function$;

CREATE OR REPLACE FUNCTION public.ai_test_spend_daily(p_days integer DEFAULT 9)
 RETURNS TABLE(day date, calls bigint, credits numeric, usd numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (created_at AT TIME ZONE 'Europe/London')::date, count(*), coalesce(sum(credits), 0), coalesce(sum(cost_usd), 0)
  FROM public.api_usage
  WHERE created_at >= now() - make_interval(days => greatest(1, least(p_days, 40)))
    AND is_test
  GROUP BY 1
$function$;
REVOKE ALL ON FUNCTION public.ai_test_spend_daily(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_test_spend_daily(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.ai_ladder_daily(p_days integer DEFAULT 9)
 RETURNS TABLE(day date, job text, rung smallint, model text, calls bigint, credits numeric, passed bigint, failed bigint, flagged bigint, errors bigint, samples bigint, mismatches bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (created_at AT TIME ZONE 'Europe/London')::date, operation, rung, coalesce(model, ''),
         count(*), coalesce(sum(credits), 0),
         count(*) FILTER (WHERE check_result = 'pass'),
         count(*) FILTER (WHERE check_result = 'fail'),
         count(*) FILTER (WHERE check_result = 'flagged'),
         count(*) FILTER (WHERE check_result = 'error'),
         count(*) FILTER (WHERE check_result = 'sample'),
         count(*) FILTER (WHERE check_result = 'sample_mismatch')
  FROM public.api_usage
  WHERE rung IS NOT NULL AND NOT is_test AND created_at >= now() - make_interval(days => greatest(1, least(p_days, 40)))
  GROUP BY 1, 2, 3, 4
$function$;

CREATE OR REPLACE FUNCTION public.ai_ladder_items_daily(p_days integer DEFAULT 9)
 RETURNS TABLE(day date, job text, items bigint, climbed bigint, flagged bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (created_at AT TIME ZONE 'Europe/London')::date, operation,
         count(DISTINCT ladder_run),
         count(DISTINCT ladder_run) FILTER (WHERE escalated),
         count(*) FILTER (WHERE check_result = 'flagged')
  FROM public.api_usage
  WHERE ladder_run IS NOT NULL AND NOT is_test AND created_at >= now() - make_interval(days => greatest(1, least(p_days, 40)))
  GROUP BY 1, 2
$function$;