CREATE TABLE public.social_suggestions (
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  platform text NOT NULL DEFAULT 'youtube' CHECK (platform IN ('youtube','bluesky')),
  results jsonb NOT NULL DEFAULT '[]'::jsonb,
  fetched_at timestamptz,
  dismissed text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (topic_id, platform)
);
REVOKE ALL ON public.social_suggestions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.social_suggestions TO service_role;
ALTER TABLE public.social_suggestions ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.social_suggestions IS 'Per-feed cache of suggested social accounts and the owner''s dismissals. Service-only: reached through server functions that check the caller manages the feed.';