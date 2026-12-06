ALTER TABLE public.source_heal_attempts
  ADD COLUMN IF NOT EXISTS tried text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS rss_url text;