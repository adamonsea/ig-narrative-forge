ALTER TABLE public.source_health_checks
  ADD COLUMN IF NOT EXISTS source_kind text NOT NULL DEFAULT 'news',
  ADD COLUMN IF NOT EXISTS broken_kind text,
  ADD COLUMN IF NOT EXISTS last_arrival_at timestamptz,
  ADD COLUMN IF NOT EXISTS normal_gap_days numeric,
  ADD COLUMN IF NOT EXISTS arrivals_24h integer,
  ADD COLUMN IF NOT EXISTS feed_name text;

CREATE TABLE public.feed_temperature (
  topic_id uuid PRIMARY KEY REFERENCES public.topics(id) ON DELETE CASCADE,
  feed_name text NOT NULL,
  slug text,
  is_customer boolean NOT NULL DEFAULT false,
  arrived_24h integer NOT NULL DEFAULT 0,
  arrived_7d integer NOT NULL DEFAULT 0,
  normal_24h numeric NOT NULL DEFAULT 0,
  normal_7d numeric NOT NULL DEFAULT 0,
  below_normal boolean NOT NULL DEFAULT false,
  last_published_at timestamptz,
  sources_healthy integer NOT NULL DEFAULT 0,
  sources_quiet integer NOT NULL DEFAULT 0,
  sources_broken integer NOT NULL DEFAULT 0,
  checked_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.feed_temperature TO authenticated;
GRANT ALL ON public.feed_temperature TO service_role;
ALTER TABLE public.feed_temperature ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read feed temperature" ON public.feed_temperature FOR SELECT TO authenticated
  USING (public.has_role((select auth.uid()), 'admin'::app_role) OR public.has_role((select auth.uid()), 'superadmin'::app_role));

CREATE TABLE public.source_health_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checked_at timestamptz NOT NULL DEFAULT now(),
  healthy integer NOT NULL DEFAULT 0,
  quiet integer NOT NULL DEFAULT 0,
  broken_site integer NOT NULL DEFAULT 0,
  broken_curatr integer NOT NULL DEFAULT 0,
  archived_sources integer NOT NULL DEFAULT 0,
  customer_feeds_below integer NOT NULL DEFAULT 0,
  email_kind text,
  emailed boolean NOT NULL DEFAULT false
);
GRANT SELECT ON public.source_health_runs TO authenticated;
GRANT ALL ON public.source_health_runs TO service_role;
ALTER TABLE public.source_health_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read source health runs" ON public.source_health_runs FOR SELECT TO authenticated
  USING (public.has_role((select auth.uid()), 'admin'::app_role) OR public.has_role((select auth.uid()), 'superadmin'::app_role));

CREATE TABLE public.source_health_alerts_sent (
  item_key text PRIMARY KEY,
  first_sent_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.source_health_alerts_sent TO service_role;
ALTER TABLE public.source_health_alerts_sent ENABLE ROW LEVEL SECURITY;