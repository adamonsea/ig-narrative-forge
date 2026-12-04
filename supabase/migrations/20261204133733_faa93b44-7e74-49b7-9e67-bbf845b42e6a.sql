ALTER TABLE public.content_sources
  ADD COLUMN IF NOT EXISTS is_own boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS own_mode text NOT NULL DEFAULT 'as_written',
  ADD COLUMN IF NOT EXISTS own_path text;
ALTER TABLE public.topic_articles
  ADD COLUMN IF NOT EXISTS is_own boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS own_mode text;
ALTER TABLE public.stories
  ADD COLUMN IF NOT EXISTS is_own boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS own_mode text;

CREATE OR REPLACE FUNCTION public.validate_own_mode() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.own_mode IS NOT NULL AND NEW.own_mode NOT IN ('as_written','summarise') THEN
    RAISE EXCEPTION 'own_mode must be as_written or summarise';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER content_sources_own_mode BEFORE INSERT OR UPDATE OF own_mode ON public.content_sources FOR EACH ROW EXECUTE FUNCTION public.validate_own_mode();
CREATE TRIGGER topic_articles_own_mode BEFORE INSERT OR UPDATE OF own_mode ON public.topic_articles FOR EACH ROW EXECUTE FUNCTION public.validate_own_mode();
CREATE TRIGGER stories_own_mode BEFORE INSERT OR UPDATE OF own_mode ON public.stories FOR EACH ROW EXECUTE FUNCTION public.validate_own_mode();

-- Arrivals from an Own source (same feed only) carry the marker; non-Own rows are untouched.
CREATE OR REPLACE FUNCTION public.mark_own_topic_article() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record;
BEGIN
  IF NEW.source_id IS NULL THEN RETURN NEW; END IF;
  SELECT is_own, own_mode, topic_id INTO s FROM public.content_sources WHERE id = NEW.source_id;
  IF s.is_own AND s.topic_id = NEW.topic_id THEN
    NEW.is_own := true;
    NEW.own_mode := coalesce(NEW.own_mode, s.own_mode);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER topic_articles_mark_own BEFORE INSERT ON public.topic_articles FOR EACH ROW EXECUTE FUNCTION public.mark_own_topic_article();

CREATE OR REPLACE FUNCTION public.mark_own_story() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ta record;
BEGIN
  IF NEW.topic_article_id IS NULL OR NEW.is_own THEN RETURN NEW; END IF;
  SELECT is_own, own_mode INTO ta FROM public.topic_articles WHERE id = NEW.topic_article_id;
  IF ta.is_own THEN NEW.is_own := true; NEW.own_mode := coalesce(NEW.own_mode, ta.own_mode, 'summarise'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stories_mark_own BEFORE INSERT ON public.stories FOR EACH ROW EXECUTE FUNCTION public.mark_own_story();
REVOKE EXECUTE ON FUNCTION public.mark_own_topic_article(), public.mark_own_story() FROM public, anon, authenticated;

-- Publish an Own article as written: no writer, no AI, the client's own words and picture.
CREATE OR REPLACE FUNCTION public.publish_own_as_written(p_topic_article_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ta record; sc record; src record; v_story uuid; para text; snippet text; cut int;
BEGIN
  SELECT * INTO ta FROM public.topic_articles WHERE id = p_topic_article_id;
  IF ta.id IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  IF NOT public.can_manage_topic(ta.topic_id) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF NOT ta.is_own THEN RAISE EXCEPTION 'Only Own articles can be published as written'; END IF;
  SELECT id INTO v_story FROM public.stories WHERE topic_article_id = ta.id LIMIT 1;
  IF v_story IS NOT NULL THEN RETURN v_story; END IF;
  SELECT * INTO sc FROM public.shared_article_content WHERE id = ta.shared_content_id;
  SELECT source_name INTO src FROM public.content_sources WHERE id = ta.source_id;

  para := btrim(split_part(regexp_replace(coalesce(sc.body, ''), E'\r', '', 'g'), E'\n\n', 1));
  IF length(para) < 80 THEN para := btrim(left(regexp_replace(coalesce(sc.body, ''), E'\\s+', ' ', 'g'), 600)); END IF;
  snippet := left(para, 420);
  IF length(para) > 420 THEN
    cut := length(snippet) - position('. ' IN reverse(snippet));
    snippet := CASE WHEN cut > 120 THEN left(snippet, cut + 1) ELSE rtrim(snippet) || '…' END;
  END IF;

  INSERT INTO public.stories (topic_article_id, shared_content_id, title, status, is_published, is_own, own_mode,
    cover_illustration_url, cover_photo_credit, cover_original_url, skip_auto_illustration, publication_name, author, slide_type)
  VALUES (ta.id, ta.shared_content_id, sc.title, 'ready', false, true, 'as_written',
    sc.image_url, CASE WHEN sc.image_url IS NOT NULL THEN coalesce(sc.image_credit, src.source_name) END, sc.image_url, true,
    coalesce(src.source_name, sc.source_domain), sc.author, 'short')
  RETURNING id INTO v_story;

  INSERT INTO public.slides (story_id, slide_number, content, word_count)
  VALUES (v_story, 1, sc.title, array_length(regexp_split_to_array(btrim(sc.title), '\s+'), 1));
  IF length(snippet) > 0 THEN
    INSERT INTO public.slides (story_id, slide_number, content, word_count)
    VALUES (v_story, 2, snippet, array_length(regexp_split_to_array(snippet, '\s+'), 1));
  END IF;

  UPDATE public.topic_articles SET processing_status = 'processed', updated_at = now() WHERE id = ta.id;
  RETURN v_story;
END $$;
REVOKE EXECUTE ON FUNCTION public.publish_own_as_written(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.publish_own_as_written(uuid) TO authenticated, service_role;

-- Public feeds only: which sources are the owner's own (name + site), for the "From [source]" label.
CREATE OR REPLACE FUNCTION public.get_topic_own_sources(p_topic_id uuid)
RETURNS TABLE(source_id uuid, source_name text, canonical_domain text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT cs.id, cs.source_name, cs.canonical_domain FROM public.content_sources cs
  JOIN public.topics t ON t.id = cs.topic_id
  WHERE cs.topic_id = p_topic_id AND cs.is_own AND t.is_public AND t.is_active
$$;
GRANT EXECUTE ON FUNCTION public.get_topic_own_sources(uuid) TO anon, authenticated, service_role;