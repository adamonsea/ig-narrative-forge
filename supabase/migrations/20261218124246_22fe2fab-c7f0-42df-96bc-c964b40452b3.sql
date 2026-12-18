ALTER TABLE public.api_usage
  ADD COLUMN IF NOT EXISTS model text,
  ADD COLUMN IF NOT EXISTS outcome text,
  ADD COLUMN IF NOT EXISTS credits numeric,
  ADD COLUMN IF NOT EXISTS input_tokens integer,
  ADD COLUMN IF NOT EXISTS output_tokens integer;
CREATE INDEX IF NOT EXISTS api_usage_created_at_idx ON public.api_usage (created_at);

CREATE OR REPLACE FUNCTION public.ai_spend_daily(p_days integer DEFAULT 9)
RETURNS TABLE(day date, job text, provider text, model text, calls bigint, refused bigint, failed bigint, credits numeric, usd numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT (created_at AT TIME ZONE 'Europe/London')::date, operation, service_name, coalesce(model, ''),
         count(*), count(*) FILTER (WHERE outcome = 'refused'), count(*) FILTER (WHERE outcome = 'failed'),
         coalesce(sum(credits), 0), coalesce(sum(cost_usd), 0)
  FROM public.api_usage
  WHERE created_at >= now() - make_interval(days => greatest(1, least(p_days, 40)))
    AND (outcome IS NOT NULL OR cost_usd > 0)
  GROUP BY 1, 2, 3, 4
$fn$;
REVOKE ALL ON FUNCTION public.ai_spend_daily(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_spend_daily(integer) TO service_role;