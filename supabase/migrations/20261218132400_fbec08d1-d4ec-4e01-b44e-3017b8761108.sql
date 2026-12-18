ALTER TABLE public.event_sources
  ADD COLUMN IF NOT EXISTS reader_model text,
  ADD COLUMN IF NOT EXISTS reader_model_checked_at timestamptz;
COMMENT ON COLUMN public.event_sources.reader_model IS 'Which reader lists the events on a text-read page: astra, deepseek or gemini. Empty = astra. Chosen by a like-for-like test against astra when the source is added, edited or re-tested.';
ALTER TABLE public.api_usage ADD COLUMN IF NOT EXISTS source_id uuid;
COMMENT ON COLUMN public.api_usage.source_id IS 'The events source a reading call was for (events_reading rows).';
CREATE INDEX IF NOT EXISTS api_usage_source_idx ON public.api_usage (source_id, created_at) WHERE source_id IS NOT NULL;