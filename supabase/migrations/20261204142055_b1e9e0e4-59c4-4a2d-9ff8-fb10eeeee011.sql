CREATE OR REPLACE FUNCTION public.return_story_to_review(p_story_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_story record;
  v_topic_id uuid;
BEGIN
  SELECT s.id, s.topic_article_id, s.article_id, s.is_own, s.own_mode,
         COALESCE(ta.topic_id, a.topic_id) AS topic_id
    INTO v_story
  FROM public.stories s
  LEFT JOIN public.topic_articles ta ON ta.id = s.topic_article_id
  LEFT JOIN public.articles a ON a.id = s.article_id
  WHERE s.id = p_story_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Story not found');
  END IF;
  v_topic_id := v_story.topic_id;

  IF NOT public.is_internal_or_admin() AND (v_topic_id IS NULL OR NOT public.can_manage_topic(v_topic_id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.visuals WHERE slide_id IN (SELECT id FROM public.slides WHERE story_id = p_story_id);
  DELETE FROM public.slides WHERE story_id = p_story_id;
  DELETE FROM public.posts WHERE story_id = p_story_id;
  DELETE FROM public.carousel_exports WHERE story_id = p_story_id;
  UPDATE public.parliamentary_mentions SET story_id = NULL WHERE story_id = p_story_id;
  DELETE FROM public.stories WHERE id = p_story_id;

  IF v_story.topic_article_id IS NOT NULL THEN
    UPDATE public.topic_articles
       SET processing_status = 'new',
           own_mode = CASE WHEN v_story.is_own AND v_story.own_mode IS NOT NULL THEN v_story.own_mode ELSE own_mode END,
           updated_at = now()
     WHERE id = v_story.topic_article_id;
  END IF;

  IF v_story.article_id IS NOT NULL THEN
    UPDATE public.articles SET processing_status = 'new', updated_at = now()
     WHERE id = v_story.article_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'story_id', p_story_id, 'topic_article_id', v_story.topic_article_id);
END;
$$;

REVOKE ALL ON FUNCTION public.return_story_to_review(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.return_story_to_review(uuid) TO authenticated, service_role;