-- Unpublish returns a story to the Story pool; Delete still suppresses. Runs on the private
-- "zztest Own content" feed as its owner (simulated JWT claims). Everything rolls back.
DO $test$
DECLARE
  feed uuid; owner uuid; other_owner uuid; ta_own uuid; ta_norm uuid; sc uuid; st uuid; passed int := 0; n int; v jsonb;
BEGIN
  SELECT id, created_by INTO feed, owner FROM public.topics WHERE name = 'zztest Own content' LIMIT 1;
  IF feed IS NULL THEN RAISE EXCEPTION 'zztest Own content feed missing'; END IF;
  SELECT t.created_by INTO other_owner FROM public.topics t WHERE t.created_by IS NOT NULL AND t.created_by <> owner
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = t.created_by AND r.role IN ('admin','superadmin')) LIMIT 1;

  -- Own arrival (real test post, or a fresh one) and a normal arrival.
  SELECT id INTO ta_own FROM public.topic_articles WHERE topic_id = feed AND is_own LIMIT 1;
  INSERT INTO public.shared_article_content(url, normalized_url, title, body, source_domain)
    VALUES ('https://zztest.example/rtr-' || left(gen_random_uuid()::text, 8), 'zztest-rtr-' || left(gen_random_uuid()::text, 8), 'zztest normal', 'body', 'zztest.example') RETURNING id INTO sc;
  INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed, 'processed') RETURNING id INTO ta_norm;
  UPDATE public.topic_articles SET processing_status = 'processed' WHERE id = ta_own;

  PERFORM set_config('request.jwt.claim.sub', owner::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner, 'role', 'authenticated')::text, true);

  -- 1-2: Unpublish normal and Own -> new, not suppressed, Own keeps its mode.
  FOR i IN 1..2 LOOP
    INSERT INTO public.stories(title, topic_article_id, status, is_published, own_mode)
      VALUES ('zztest rtr', CASE WHEN i = 1 THEN ta_norm ELSE ta_own END, 'published', true,
              CASE WHEN i = 2 THEN 'summarise' END) RETURNING id INTO st;
    INSERT INTO public.slides(story_id, slide_number, content) VALUES (st, 1, 'x');
    v := public.return_story_to_review(st);
    IF NOT (v->>'success')::boolean THEN RAISE EXCEPTION 'unpublish failed: %', v; END IF;
    SELECT count(*) INTO n FROM public.topic_articles ta JOIN public.shared_article_content s ON s.id = ta.shared_content_id
      WHERE ta.id = CASE WHEN i = 1 THEN ta_norm ELSE ta_own END AND ta.processing_status = 'new'
        AND NOT EXISTS (SELECT 1 FROM public.discarded_articles d WHERE d.topic_id = feed AND d.normalized_url = s.normalized_url);
    IF n <> 1 THEN RAISE EXCEPTION 'unpublished story % not back in Story pool', i; END IF;
    IF EXISTS (SELECT 1 FROM public.stories WHERE id = st) OR EXISTS (SELECT 1 FROM public.slides WHERE story_id = st) THEN
      RAISE EXCEPTION 'story % not removed', i; END IF;
    passed := passed + 1;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.topic_articles WHERE id = ta_own AND is_own AND own_mode = 'summarise') THEN
    RAISE EXCEPTION 'Own item lost its Own mode'; END IF; passed := passed + 1;

  -- 4: another owner cannot unpublish this feed's story.
  INSERT INTO public.stories(title, topic_article_id, status, is_published) VALUES ('zztest rtr', ta_norm, 'published', true) RETURNING id INTO st;
  PERFORM set_config('request.jwt.claim.sub', other_owner::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', other_owner, 'role', 'authenticated')::text, true);
  BEGIN
    PERFORM public.return_story_to_review(st);
    RAISE EXCEPTION 'other owner was allowed';
  EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1;
  END;

  -- 5: Delete still discards and suppresses.
  PERFORM set_config('request.jwt.claim.sub', owner::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner, 'role', 'authenticated')::text, true);
  v := public.delete_story_cascade(st);
  SELECT count(*) INTO n FROM public.topic_articles ta JOIN public.shared_article_content s ON s.id = ta.shared_content_id
    WHERE ta.id = ta_norm AND ta.processing_status = 'discarded'
      AND EXISTS (SELECT 1 FROM public.discarded_articles d WHERE d.topic_id = feed AND d.normalized_url = s.normalized_url);
  IF n <> 1 THEN RAISE EXCEPTION 'delete no longer suppresses'; END IF; passed := passed + 1;

  RAISE EXCEPTION 'zztest_success_rollback:%', passed;
EXCEPTION WHEN others THEN
  IF sqlerrm NOT LIKE 'zztest_success_rollback:%' THEN RAISE; END IF;
  RAISE EXCEPTION 'RTR_SQL_PASS %', split_part(sqlerrm, ':', 2);
END
$test$;
