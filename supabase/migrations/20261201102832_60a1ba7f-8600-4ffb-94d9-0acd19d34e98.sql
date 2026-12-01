ALTER TABLE public.events ADD COLUMN IF NOT EXISTS tags text[];
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS tags text[];
CREATE INDEX IF NOT EXISTS events_tags_gin ON public.events USING gin (tags);
CREATE INDEX IF NOT EXISTS stories_tags_gin ON public.stories USING gin (tags);