ALTER TABLE public.api_usage ADD COLUMN IF NOT EXISTS fallback_reason text;
COMMENT ON COLUMN public.api_usage.fallback_reason IS 'Set on a gateway call that ran because DeepSeek did not answer: insufficient_balance, rate_limit, timeout or error.';
CREATE INDEX IF NOT EXISTS api_usage_fallback_idx ON public.api_usage (created_at) WHERE fallback_reason IS NOT NULL;

CREATE TABLE public.ai_provider_daily (
  day date NOT NULL,
  provider text NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  spend_credits numeric,
  spend_usd numeric,
  fallbacks integer NOT NULL DEFAULT 0,
  deepseek_balance_usd numeric,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, provider)
);
COMMENT ON TABLE public.ai_provider_daily IS 'One row per London day per AI provider. Gateway spend is Lovable credits from our own call records. DeepSeek spend is the fall in its balance since the day before (empty on the first day or after a top-up). fallbacks = calls that moved from DeepSeek to the gateway that day.';
GRANT SELECT ON public.ai_provider_daily TO authenticated;
GRANT ALL ON public.ai_provider_daily TO service_role;
ALTER TABLE public.ai_provider_daily ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read provider daily" ON public.ai_provider_daily FOR SELECT TO authenticated
  USING (public.has_role((select auth.uid()), 'admin'::app_role));

CREATE OR REPLACE FUNCTION public.refresh_ai_provider_daily(p_deepseek_balance numeric DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Europe/London')::date;
BEGIN
  INSERT INTO public.ai_provider_daily AS t (day, provider, calls, spend_credits, fallbacks, deepseek_balance_usd, updated_at)
  SELECT d.day, p.provider, coalesce(u.calls, 0),
         CASE WHEN p.provider = 'gateway' THEN coalesce(u.credits, 0) END,
         coalesce(f.n, 0),
         CASE WHEN p.provider = 'deepseek' AND d.day = v_today THEN p_deepseek_balance END,
         now()
  FROM (VALUES (v_today - 1), (v_today)) AS d(day)
  CROSS JOIN (VALUES ('deepseek'), ('gateway')) AS p(provider)
  LEFT JOIN (
    SELECT (created_at AT TIME ZONE 'Europe/London')::date AS day, service_name AS provider,
           count(*)::int AS calls, coalesce(sum(credits), 0) AS credits
    FROM public.api_usage
    WHERE created_at >= now() - interval '3 days' AND outcome IS NOT NULL
    GROUP BY 1, 2
  ) u ON u.day = d.day AND u.provider = p.provider
  LEFT JOIN (
    SELECT (created_at AT TIME ZONE 'Europe/London')::date AS day, count(*)::int AS n
    FROM public.api_usage
    WHERE created_at >= now() - interval '3 days' AND fallback_reason IS NOT NULL
    GROUP BY 1
  ) f ON f.day = d.day
  ON CONFLICT (day, provider) DO UPDATE
    SET calls = excluded.calls, spend_credits = excluded.spend_credits, fallbacks = excluded.fallbacks,
        deepseek_balance_usd = coalesce(excluded.deepseek_balance_usd, t.deepseek_balance_usd),
        updated_at = now();

  UPDATE public.ai_provider_daily t
  SET spend_usd = CASE WHEN y.deepseek_balance_usd >= t.deepseek_balance_usd THEN y.deepseek_balance_usd - t.deepseek_balance_usd END
  FROM public.ai_provider_daily y
  WHERE t.provider = 'deepseek' AND t.day = v_today AND t.deepseek_balance_usd IS NOT NULL
    AND y.provider = 'deepseek' AND y.day = v_today - 1;
END $$;
REVOKE ALL ON FUNCTION public.refresh_ai_provider_daily(numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_ai_provider_daily(numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.ai_fallbacks_daily(p_days integer DEFAULT 2)
RETURNS TABLE(day date, job text, reason text, calls bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (created_at AT TIME ZONE 'Europe/London')::date, operation, fallback_reason, count(*)
  FROM public.api_usage
  WHERE created_at >= now() - make_interval(days => greatest(1, least(p_days, 40)))
    AND fallback_reason IS NOT NULL
  GROUP BY 1, 2, 3
$$;
REVOKE ALL ON FUNCTION public.ai_fallbacks_daily(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_fallbacks_daily(integer) TO service_role;