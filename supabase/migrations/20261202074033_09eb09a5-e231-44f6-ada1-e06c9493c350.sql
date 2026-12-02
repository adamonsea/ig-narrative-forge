ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS story_adaptive_min_cards integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS story_adaptive_max_cards integer NOT NULL DEFAULT 5;

CREATE OR REPLACE FUNCTION public.validate_adaptive_story_cards()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.story_adaptive_min_cards < 2 OR NEW.story_adaptive_max_cards > 12
     OR NEW.story_adaptive_min_cards > NEW.story_adaptive_max_cards THEN
    RAISE EXCEPTION 'Choose minimum and maximum cards between 2 and 12, with minimum no greater than maximum' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_adaptive_story_cards() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER validate_adaptive_story_cards
  BEFORE INSERT OR UPDATE OF story_adaptive_min_cards, story_adaptive_max_cards ON public.topics
  FOR EACH ROW EXECUTE FUNCTION public.validate_adaptive_story_cards();
COMMENT ON COLUMN public.topics.story_adaptive_min_cards IS 'Minimum target cards, headline included, for new Adaptive news summaries only. Snippets retain their three-card safety cap. Existing stories and explicit per-story lengths are unchanged.';
COMMENT ON COLUMN public.topics.story_adaptive_max_cards IS 'Maximum cards, headline included, for new Adaptive news summaries only. Separate from any future publisher-owned content policy.';