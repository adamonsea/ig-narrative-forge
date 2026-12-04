CREATE OR REPLACE FUNCTION public.mark_own_story() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ta record; sc record; src_name text;
BEGIN
  IF NEW.topic_article_id IS NULL OR NEW.is_own THEN RETURN NEW; END IF;
  SELECT is_own, own_mode, shared_content_id, source_id INTO ta FROM public.topic_articles WHERE id = NEW.topic_article_id;
  IF ta.is_own THEN
    NEW.is_own := true;
    NEW.own_mode := coalesce(NEW.own_mode, ta.own_mode, 'summarise');
    IF NEW.cover_illustration_url IS NULL THEN
      SELECT image_url, image_credit INTO sc FROM public.shared_article_content WHERE id = ta.shared_content_id;
      IF sc.image_url IS NOT NULL THEN
        SELECT source_name INTO src_name FROM public.content_sources WHERE id = ta.source_id;
        NEW.cover_illustration_url := sc.image_url;
        NEW.cover_original_url := sc.image_url;
        NEW.cover_photo_credit := coalesce(sc.image_credit, src_name);
        NEW.skip_auto_illustration := true;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.mark_own_story() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_topic_own_stories(p_topic_id uuid)
RETURNS TABLE(story_id uuid, own_mode text, source_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, coalesce(s.own_mode, 'summarise'), cs.source_name
  FROM public.stories s
  JOIN public.topic_articles ta ON ta.id = s.topic_article_id
  JOIN public.topics t ON t.id = ta.topic_id
  LEFT JOIN public.content_sources cs ON cs.id = ta.source_id
  WHERE ta.topic_id = p_topic_id AND s.is_own AND s.is_published AND t.is_public AND t.is_active
  ORDER BY s.published_at DESC NULLS LAST
  LIMIT 500
$$;
GRANT EXECUTE ON FUNCTION public.get_topic_own_stories(uuid) TO anon, authenticated, service_role;
DROP FUNCTION IF EXISTS public.get_topic_own_sources(uuid);