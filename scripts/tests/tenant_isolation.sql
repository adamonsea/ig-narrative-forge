-- Customer separation check (run after every change). Two zztest feeds in the same town for two
-- ordinary owners, simulated with JWT claims (no accounts, no emails). Everything rolls back.
DO $test$
DECLARE
  owner_a uuid; owner_b uuid; feed_a uuid; feed_b uuid; src_a uuid; src_b uuid;
  n integer; passed integer := 0; v jsonb; soc_b uuid; item_b uuid; link_b uuid; sc_b uuid; ta_b uuid; ta_cross uuid; own_flag boolean;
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
  -- Social sources: B follows a channel and has one approved Short on its private feed.
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  UPDATE public.topics SET social_sources_enabled = true WHERE id IN (feed_a, feed_b);
  INSERT INTO public.social_sources(topic_id, platform, account_id, account_name, url)
    VALUES (feed_b, 'youtube', 'UCzztest', 'zztest channel', 'https://www.youtube.com/channel/UCzztest') RETURNING id INTO soc_b;
  INSERT INTO public.social_items(topic_id, source_id, platform, external_id, account_id, account_name, title, url, published_at, status)
    VALUES (feed_b, soc_b, 'youtube', 'zzvid', 'UCzztest', 'zztest channel', 'zztest short', 'https://www.youtube.com/shorts/zzvid', now(), 'approved')
    RETURNING id INTO item_b;
  -- Picked social links: B has one live link on its private feed.
  INSERT INTO public.social_links(topic_id, platform, url, external_id, kind, headline, posted_by, show_until)
    VALUES (feed_b, 'facebook', 'https://www.facebook.com/reel/1708261330373296/', 'zzlink', 'reel', 'zztest link', 'zztest', now() + interval '7 days')
    RETURNING id INTO link_b;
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
  -- Social sources: A reaches none of B's channels or Shorts, by table, lookup or action.
  BEGIN
    SELECT count(*) INTO n FROM public.social_sources WHERE topic_id = feed_b;
    IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s channels'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  BEGIN
    SELECT count(*) INTO n FROM public.social_items WHERE topic_id = feed_b;
    IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s Shorts'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  -- Channel suggestions and dismissals are service-only: no owner can read or change another feed's (or their own) rows directly.
  BEGIN
    SELECT count(*) INTO n FROM public.social_suggestions;
    IF n <> 0 THEN RAISE EXCEPTION 'A can read channel suggestions directly'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  BEGIN
    INSERT INTO public.social_suggestions(topic_id, dismissed) VALUES (feed_b, ARRAY['x']);
    RAISE EXCEPTION 'A can write B''s channel suggestions';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  IF public.get_topic_social(feed_b) IS NOT NULL THEN RAISE EXCEPTION 'A can list B''s channels and Shorts'; END IF; passed := passed + 1;
  IF public.get_topic_social(feed_a) IS NULL THEN RAISE EXCEPTION 'Owner A cannot list own channels'; END IF; passed := passed + 1;
  BEGIN
    PERFORM public.set_social_item_status(item_b, 'skipped');
    RAISE EXCEPTION 'A can decide B''s Short';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  -- A reader report only reaches items showing on a public feed: it cannot flag (or probe) another owner's private feed.
  IF public.report_social_item(item_b) THEN RAISE EXCEPTION 'A can report an item on B''s private feed'; END IF; passed := passed + 1;
  -- Picked social links: A reaches none of B's, by table, lookup or action; B's own lookup and Remove work.
  BEGIN
    SELECT count(*) INTO n FROM public.social_links WHERE topic_id = feed_b;
    IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s picked links from the table'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  IF public.get_topic_social_links_desk(feed_b) IS NOT NULL THEN RAISE EXCEPTION 'A can list B''s picked links'; END IF; passed := passed + 1;
  SELECT count(*) INTO n FROM public.get_topic_social_links(feed_b);
  IF n <> 0 THEN RAISE EXCEPTION 'A can see picked links on B''s private feed'; END IF; passed := passed + 1;
  BEGIN
    PERFORM public.set_social_link_status(link_b, 'remove');
    RAISE EXCEPTION 'A can remove B''s picked link';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  IF public.report_social_link(link_b) THEN RAISE EXCEPTION 'A can report a link on B''s private feed'; END IF; passed := passed + 1;
  BEGIN
    PERFORM public.set_social_source_active(soc_b, false);
    RAISE EXCEPTION 'A can archive B''s channel';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  SELECT count(*) INTO n FROM public.get_topic_social_items(feed_b);
  IF n <> 0 THEN RAISE EXCEPTION 'A can see Shorts on B''s private feed'; END IF; passed := passed + 1;
  -- Guard helpers are revoked from app roles; check them with A's claims as the database owner.
  EXECUTE 'RESET ROLE';
  IF NOT public.can_manage_topic(feed_a) THEN RAISE EXCEPTION 'Owner A cannot manage own feed'; END IF; passed := passed + 1;
  IF public.can_manage_topic(feed_b) THEN RAISE EXCEPTION 'A can manage B''s feed'; END IF; passed := passed + 1;
  IF public.can_view_topic_stats(feed_b) THEN RAISE EXCEPTION 'A can view B''s stats'; END IF; passed := passed + 1;

  -- Positive control: B previews and decides its own Short.
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_b, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*) INTO n FROM public.get_topic_social_items(feed_b);
  IF n <> 1 THEN RAISE EXCEPTION 'Owner B cannot preview own Short'; END IF; passed := passed + 1;
  IF NOT public.set_social_item_status(item_b, 'approved') THEN RAISE EXCEPTION 'Owner B cannot decide own Short'; END IF; passed := passed + 1;
  IF jsonb_array_length(public.get_topic_social_links_desk(feed_b)->'links') <> 1 THEN RAISE EXCEPTION 'Owner B cannot list own picked link'; END IF; passed := passed + 1;
  PERFORM public.set_social_link_status(link_b, 'remove');
  IF jsonb_array_length(public.get_topic_social_links_desk(feed_b)->'links') <> 0 THEN RAISE EXCEPTION 'Owner B cannot remove own picked link'; END IF; passed := passed + 1;

  -- Anonymous readers never see the private feed.
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  EXECUTE 'SET LOCAL ROLE anon';
  SELECT count(*) INTO n FROM public.topics WHERE id = feed_b;
  IF n <> 0 THEN RAISE EXCEPTION 'Anonymous reader can see private feed'; END IF; passed := passed + 1;
  SELECT count(*) INTO n FROM public.get_topic_social_items(feed_b);
  IF n <> 0 THEN RAISE EXCEPTION 'Anonymous reader can see Shorts on a private feed'; END IF; passed := passed + 1;
  SELECT count(*) INTO n FROM public.get_topic_social_links(feed_b);
  IF n <> 0 THEN RAISE EXCEPTION 'Anonymous reader can see picked links on a private feed'; END IF; passed := passed + 1;
  BEGIN
    SELECT count(*) INTO n FROM public.social_links;
    IF n <> 0 THEN RAISE EXCEPTION 'Anonymous reader can read picked links from the table'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
  BEGIN
    PERFORM public.get_topic_social(feed_b);
    RAISE EXCEPTION 'Anonymous caller can list channels';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; passed := passed + 1;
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
