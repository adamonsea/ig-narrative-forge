ALTER TABLE public.event_sources
  ADD COLUMN IF NOT EXISTS page_fingerprint text,
  ADD COLUMN IF NOT EXISTS page_read_at timestamptz;
COMMENT ON COLUMN public.event_sources.page_fingerprint IS 'Hash of the page''s cleaned text at the last successful text read; an unchanged page skips the model call.';
COMMENT ON COLUMN public.event_sources.page_read_at IS 'When the text reader last read this page in full (re-read at least once per London day).';