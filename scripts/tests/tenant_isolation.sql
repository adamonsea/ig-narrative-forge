-- Customer separation check (run after every change). Two zztest feeds in the same town for two
-- ordinary owners, simulated with JWT claims (no accounts, no emails). Everything rolls back.
DO $test$
DECLARE
  owner_a uuid; owner_b uuid; feed_a uuid; feed_b uuid; src_a uuid; src_b uuid;
  n integer; passed integer := 0; v jsonb; sc_b uuid; ta_b uuid; ta_cross uuid; own_flag boolean;
BEGIN
  SELECT jsonb_agg(id ORDER BY id) INTO v FROM (
    SELECT DISTINCT t.created_by id FROM public.topics t
    WHERE t.created_by IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.user_roles r WHERE r.user_id = t.created_by AND r.role IN ('admin','superadmin'))
    ORDER BY 1 LIMIT 2) x;
  owner_a := (v->>0)::uuid; owner_b := (v->>1)::uuid;
  IF owner_a IS NULL OR owner_b IS NULL THEN RAISE EXCEPTION 'Two ordinary feed owners are required'; END IF;

  INSERT INTO public.topics(name, slug, created_by, topic_type, region, is_public, is_active)
    VALUES ('zztest A', 'zztest-sep-a-' || left(gen_random_uuid()::text, 8), owner_a, 'regional', 'Zztest Town', true, true)
    RETURNING id INTO feed_a;
  INSERT INTO public.topics(name, slug, created_by, topic_type, region, is_public, is_active)
    VALUES ('zztest B', 'zztest-sep-b-' || left(gen_random_uuid()::text, 8), owner_b, 'regional', 'Zztest Town', false, true)
    RETURNING id INTO feed_b;
  INSERT INTO public.content_sources(source_name, feed_url, canonical_domain, topic_id, region)
    VALUES ('zztest shared', 'https://zztest.example/news', 'zztest.example', feed_a, 'Zztest Town') RETURNING id INTO src_a;
  INSERT INTO public.content_sources(source_name, feed_url, canonical_domain, topic_id, region)
    VALUES ('zztest shared', 'https://zztest.example/news', 'zztest.example', feed_b, 'Zztest Town') RETURNING id INTO src_b;
  INSERT INTO public.topic_newsletter_signups(topic_id, email, is_active)
    VALUES (feed_b, 'zztest-subscriber@curatr.invalid', true);
  -- Own content: B's Own source and one Own arrival on B's feed.
  UPDATE public.content_sources SET is_own = true, own_mode = 'as_written', own_path = 'https://zztest.example/news/' WHERE id = src_b;
  INSERT INTO public.shared_article_content(url, normalized_url, title, body, source_domain)
    VALUES ('https://zztest.example/news/zz-' || left(gen_random_uuid()::text, 8), 'zztest-own', 'zztest own piece', 'zztest body', 'zztest.example')
    RETURNING id INTO sc_b;
  INSERT INTO public.topic_articles(shared_content_id, topic_id, source_id, processing_status)
    VALUES (sc_b, feed_b, src_b, 'new') RETURNING id INTO ta_b;
  -- B's Own source never marks an arrival on another feed as Own.
  INSERT INTO public.topic_articles(shared_content_id, topic_id, source_id, processing_status)
    VALUES (sc_b, feed_a, src_b, 'new') RETURNING id INTO ta_cross;
  SELECT is_own INTO own_flag FROM public.topic_articles WHERE id = ta_cross;
  IF own_flag THEN RAISE EXCEPTION 'Own marker crossed to another feed'; END IF; passed := passed + 1;
  DELETE FROM public.topic_articles WHERE id = ta_cross;
  SELECT is_own INTO own_flag FROM public.topic_articles WHERE id = ta_b;
  IF NOT own_flag THEN RAISE EXCEPTION 'Own arrival not marked on its own feed'; END IF; passed := passed + 1;

  -- Act as owner A, through row-level security.
  PERFORM set_config('request.jwt.claim.sub', owner_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- Positive control: A manages A.
  UPDATE public.content_sources SET source_name = 'zztest own' WHERE id = src_a; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Owner A cannot edit own source'; END IF; passed := passed + 1;

  -- Nothing of B's reaches A.
  SELECT count(*) INTO n FROM public.topics WHERE id = feed_b;
  IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s private feed'; END IF; passed := passed + 1;
  UPDATE public.topics SET name = 'hijack' WHERE id = feed_b; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A can edit B''s feed'; END IF; passed := passed + 1;
  UPDATE public.content_sources SET source_name = 'hijack' WHERE id = src_b; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A can edit B''s source'; END IF; passed := passed + 1;
  DELETE FROM public.content_sources WHERE id = src_b; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A can delete B''s source'; END IF; passed := passed + 1;
  BEGIN
    SELECT count(*) INTO n FROM public.topic_newsletter_signups WHERE topic_id = feed_b;
    IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s subscribers'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  BEGIN
    SELECT count(*) INTO n FROM public.user_credits WHERE user_id = owner_b;
    IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s credits'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  BEGIN
    SELECT count(*) INTO n FROM public.feed_api_tokens WHERE topic_id = feed_b;
    IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s Feed API tokens'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  BEGIN
    SELECT count(*) INTO n FROM public.topic_mcp_keys WHERE topic_id = feed_b;
    IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s ChatGPT/Claude keys'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  BEGIN
    PERFORM public.deduct_user_credits(owner_a, -100, 'zztest', NULL);
    RAISE EXCEPTION 'Signed-in user can call deduct_user_credits';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  IF public.get_topic_readership(feed_b) IS NOT NULL THEN RAISE EXCEPTION 'A can read B''s Readership'; END IF; passed := passed + 1;
  UPDATE public.content_sources SET is_own = false WHERE id = src_b; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A can change B''s Own switch'; END IF; passed := passed + 1;
  UPDATE public.topic_articles SET own_mode = 'summarise' WHERE id = ta_b; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A can change B''s Own article'; END IF; passed := passed + 1;
  BEGIN
    PERFORM public.publish_own_as_written(ta_b);
    RAISE EXCEPTION 'A can publish B''s Own article';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  SELECT count(*) INTO n FROM public.get_topic_own_stories(feed_b);
  IF n <> 0 THEN RAISE EXCEPTION 'A can list B''s Own stories'; END IF; passed := passed + 1;
  -- Guard helpers are revoked from app roles; check them with A's claims as the database owner.
  EXECUTE 'RESET ROLE';
  IF NOT public.can_manage_topic(feed_a) THEN RAISE EXCEPTION 'Owner A cannot manage own feed'; END IF; passed := passed + 1;
  IF public.can_manage_topic(feed_b) THEN RAISE EXCEPTION 'A can manage B''s feed'; END IF; passed := passed + 1;
  IF public.can_view_topic_stats(feed_b) THEN RAISE EXCEPTION 'A can view B''s stats'; END IF; passed := passed + 1;

  -- Anonymous readers never see the private feed.
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  EXECUTE 'SET LOCAL ROLE anon';
  SELECT count(*) INTO n FROM public.topics WHERE id = feed_b;
  IF n <> 0 THEN RAISE EXCEPTION 'Anonymous reader can see private feed'; END IF; passed := passed + 1;
  EXECUTE 'RESET ROLE';

  -- Data audit: nothing has ever crossed owners.
  SELECT count(*) INTO n FROM public.topic_articles ta JOIN public.topics t ON t.id = ta.topic_id
    JOIN public.content_sources cs ON cs.id = ta.source_id JOIN public.topics st ON st.id = cs.topic_id
    WHERE st.created_by <> t.created_by;
  IF n <> 0 THEN RAISE EXCEPTION '% stories filed under another owner''s source', n; END IF; passed := passed + 1;
  SELECT count(*) INTO n FROM public.topic_sources ts JOIN public.topics t ON t.id = ts.topic_id
    JOIN public.content_sources cs ON cs.id = ts.source_id JOIN public.topics st ON st.id = cs.topic_id
    WHERE st.created_by <> t.created_by;
  IF n <> 0 THEN RAISE EXCEPTION '% source links cross owners', n; END IF; passed := passed + 1;
  SELECT count(*) INTO n FROM public.content_sources WHERE topic_id IS NULL AND coalesce(is_active, true);
  IF n <> 0 THEN RAISE EXCEPTION '% active sources have no feed', n; END IF; passed := passed + 1;

  RAISE EXCEPTION 'zztest_success_rollback:%', passed;
EXCEPTION WHEN others THEN
  IF sqlerrm NOT LIKE 'zztest_success_rollback:%' THEN RAISE; END IF;
  RAISE EXCEPTION 'TENANT_SQL_PASS %', split_part(sqlerrm, ':', 2);
END
$test$;
