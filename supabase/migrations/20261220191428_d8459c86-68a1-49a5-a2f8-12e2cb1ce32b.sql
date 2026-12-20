ALTER TABLE public.topics ADD COLUMN IF NOT EXISTS picture_style_card jsonb;

CREATE OR REPLACE FUNCTION public.refresh_ai_provider_daily(p_deepseek_balance numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Europe/London')::date;
BEGIN
  INSERT INTO public.ai_provider_daily AS t (day, provider, calls, spend_credits, spend_usd, fallbacks, deepseek_balance_usd, updated_at)
  SELECT d.day, p.provider, coalesce(u.calls, 0),
         CASE WHEN p.provider = 'gateway' THEN coalesce(u.credits, 0) END,
         CASE WHEN p.provider IN ('openai', 'replicate', 'firecrawl') THEN coalesce(u.usd, 0) END,
         CASE WHEN p.provider IN ('deepseek', 'gateway') THEN coalesce(f.n, 0) ELSE 0 END,
         CASE WHEN p.provider = 'deepseek' AND d.day = v_today THEN p_deepseek_balance END,
         now()
  FROM (VALUES (v_today - 1), (v_today)) AS d(day)
  CROSS JOIN (VALUES ('deepseek'), ('gateway'), ('openai'), ('replicate'), ('firecrawl')) AS p(provider)
  LEFT JOIN (
    SELECT (created_at AT TIME ZONE 'Europe/London')::date AS day,
           CASE WHEN service_name LIKE 'replicate%' THEN 'replicate'
                WHEN service_name LIKE 'openai%' THEN 'openai'
                ELSE service_name END AS provider,
           count(*)::int AS calls, coalesce(sum(credits), 0) AS credits, coalesce(sum(cost_usd), 0) AS usd
    FROM public.api_usage
    WHERE created_at >= now() - interval '3 days' AND (outcome IS NOT NULL OR cost_usd > 0)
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
        spend_usd = CASE WHEN t.provider = 'deepseek' THEN t.spend_usd ELSE excluded.spend_usd END,
        deepseek_balance_usd = coalesce(excluded.deepseek_balance_usd, t.deepseek_balance_usd),
        updated_at = now();

  UPDATE public.ai_provider_daily t
  SET spend_usd = CASE WHEN y.deepseek_balance_usd >= t.deepseek_balance_usd THEN y.deepseek_balance_usd - t.deepseek_balance_usd END
  FROM public.ai_provider_daily y
  WHERE t.provider = 'deepseek' AND t.day = v_today AND t.deepseek_balance_usd IS NOT NULL
    AND y.provider = 'deepseek' AND y.day = v_today - 1;
END $function$;

REVOKE ALL ON FUNCTION public.refresh_ai_provider_daily(numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_ai_provider_daily(numeric) TO service_role;