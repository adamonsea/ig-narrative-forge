ALTER TABLE public.stories
  ADD COLUMN IF NOT EXISTS cover_share_url text,
  ADD COLUMN IF NOT EXISTS cover_share_width integer,
  ADD COLUMN IF NOT EXISTS cover_share_height integer,
  ADD COLUMN IF NOT EXISTS cover_share_bytes integer;

COMMENT ON COLUMN public.stories.cover_share_url IS 'JPG copy of the cover picture for Slack, link previews, RSS and email. Cleared whenever the cover changes without a new copy.';

-- A share never shows an old picture: any write that changes the cover without supplying a new JPG copy clears the copy.
CREATE OR REPLACE FUNCTION public.clear_stale_share_copy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.cover_illustration_url IS DISTINCT FROM OLD.cover_illustration_url
     AND NEW.cover_share_url IS NOT DISTINCT FROM OLD.cover_share_url THEN
    NEW.cover_share_url := NULL;
    NEW.cover_share_width := NULL;
    NEW.cover_share_height := NULL;
    NEW.cover_share_bytes := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS clear_stale_share_copy ON public.stories;
CREATE TRIGGER clear_stale_share_copy
  BEFORE UPDATE OF cover_illustration_url ON public.stories
  FOR EACH ROW EXECUTE FUNCTION public.clear_stale_share_copy();