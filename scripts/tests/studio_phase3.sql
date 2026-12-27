-- Studio Phase 3 (refine a feed by chatting): owner separation, access level, removal and archive
-- rules, run as two ordinary owners with simulated JWT claims on throwaway private zztest feeds.
-- No accounts, no emails, no pictures. Everything rolls back.
DO $test$
DECLARE
  owner_a uuid; owner_b uuid; feed_a uuid; feed_b uuid; v jsonb; n int; t text; rejected boolean;
  sc uuid; a_pool uuid; a_live uuid; b_pool uuid; b_live uuid; s_a uuid; s_b uuid;
  new_tools text[] := ARRAY['update_coverage','remove_stories','set_autopilot','archive_feed'];
BEGIN
 SELECT jsonb_agg(id ORDER BY id) INTO v FROM (
   SELECT DISTINCT t.created_by id FROM public.topics t
   WHERE t.created_by IS NOT NULL AND NOT EXISTS (
     SELECT 1 FROM public.user_roles r WHERE r.user_id = t.created_by AND r.role IN ('admin','superadmin'))
   ORDER BY 1 LIMIT 2) x;
 owner_a := (v->>0)::uuid; owner_b := (v->>1)::uuid;
 IF owner_a IS NULL OR owner_b IS NULL THEN RAISE EXCEPTION 'Two ordinary feed owners are required'; END IF;
 BEGIN
  -- Fixtures: two private feeds, each with one waiting story and one live story.
  INSERT INTO public.topics(name, slug, created_by, topic_type, is_public, is_active, keywords, negative_keywords)
    VALUES ('zztest P3 A', 'zztest-p3-a-' || left(gen_random_uuid()::text, 8), owner_a, 'keyword', false, true, ARRAY['design','crypto'], ARRAY['football']) RETURNING id INTO feed_a;
  INSERT INTO public.topics(name, slug, created_by, topic_type, is_public, is_active, keywords)
    VALUES ('zztest P3 B', 'zztest-p3-b-' || left(gen_random_uuid()::text, 8), owner_b, 'keyword', false, true, ARRAY['design']) RETURNING id INTO feed_b;
  INSERT INTO public.topic_automation_settings(topic_id) SELECT x FROM unnest(ARRAY[feed_a, feed_b]) x
    WHERE NOT EXISTS (SELECT 1 FROM public.topic_automation_settings s WHERE s.topic_id = x);
  UPDATE public.topic_automation_settings SET automation_mode = 'auto_gather', auto_illustrate_in_holiday = true WHERE topic_id IN (feed_a, feed_b);
  FOR i IN 1..4 LOOP
    INSERT INTO public.shared_article_content(url, normalized_url, title, body, source_domain)
      VALUES ('https://zztest.example/p3-' || i || '-' || left(gen_random_uuid()::text, 8), 'zztest-p3-' || i || '-' || left(gen_random_uuid()::text, 8), 'zztest p3 ' || i, 'body', 'zztest.example') RETURNING id INTO sc;
    IF i = 1 THEN INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed_a, 'new') RETURNING id INTO a_pool;
    ELSIF i = 2 THEN INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed_a, 'processed') RETURNING id INTO a_live;
    ELSIF i = 3 THEN INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed_b, 'new') RETURNING id INTO b_pool;
    ELSE INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed_b, 'processed') RETURNING id INTO b_live; END IF;
  END LOOP;
  -- Kept off Autopilot pictures and Slack: skip_auto_illustration, and no channels on a new feed.
  INSERT INTO public.stories(title, topic_article_id, status, is_published, skip_auto_illustration) VALUES ('zztest p3 live a', a_live, 'published', true, true) RETURNING id INTO s_a;
  INSERT INTO public.stories(title, topic_article_id, status, is_published, skip_auto_illustration) VALUES ('zztest p3 live b', b_live, 'published', true, true) RETURNING id INTO s_b;
  INSERT INTO public.mcp_studio_grants(user_id, client_id, client_name, version) VALUES (owner_a, 'zztest-p3', 'Studio test', 1);
  INSERT INTO public.usage_events(payer_id, topic_id, actor, kind, credits, stories, shadow, outcome)
    VALUES (owner_a, feed_a, 'system', 'rewrite', 0, 1, true, 'metered'), (owner_a, feed_a, 'system', 'rewrite', 0, 1, true, 'metered'),
           (owner_a, feed_a, 'system', 'picture', 1, 0, true, 'metered'), (owner_b, feed_b, 'system', 'picture', 3, 0, true, 'metered');

  -- Act as owner A, through row-level security.
  PERFORM set_config('request.jwt.claim.sub', owner_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- 1. Level 1 can read but not write.
  FOREACH t IN ARRAY new_tools LOOP
    rejected := false; BEGIN PERFORM public.mcp_studio_write(t, 'zztest-p3', feed_a, 0); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
    IF NOT rejected THEN RAISE EXCEPTION 'level 1 could write with %', t; END IF;
  END LOOP;
  IF NOT public.mcp_studio_call('get_stories', 'zztest-p3') THEN RAISE EXCEPTION 'level 1 read refused'; END IF;
  v := public.mcp_studio_usage(feed_a, 7);
  IF (v->>'stories_written')::int <> 2 OR (v->>'pictures_made')::int <> 1 OR (v->>'credits_used')::int <> 1 THEN RAISE EXCEPTION 'usage wrong: %', v; END IF;
  IF (public.mcp_studio_usage(feed_a, 400)->>'days')::int <> 31 THEN RAISE EXCEPTION 'usage window not capped at 31 days'; END IF;
  SELECT count(*) INTO n FROM public.topic_articles WHERE topic_id = feed_a AND processing_status = 'new'; IF n <> 1 THEN RAISE EXCEPTION 'owner cannot read own pool'; END IF;
  SELECT count(*) INTO n FROM public.stories s JOIN public.topic_articles ta ON ta.id = s.topic_article_id WHERE ta.topic_id = feed_a AND s.is_published; IF n <> 1 THEN RAISE EXCEPTION 'owner cannot read own live stories'; END IF;

  EXECUTE 'RESET ROLE';
  UPDATE public.mcp_studio_grants SET version = 2 WHERE user_id = owner_a AND client_id = 'zztest-p3';
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- 2. Level 2: own feed allowed; another owner's feed and no feed refused, for every new tool.
  FOREACH t IN ARRAY new_tools LOOP
    PERFORM public.mcp_studio_write(t, 'zztest-p3', feed_a, 0);
    rejected := false; BEGIN PERFORM public.mcp_studio_write(t, 'zztest-p3', feed_b, 0); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
    IF NOT rejected THEN RAISE EXCEPTION '% allowed on another owner''s feed', t; END IF;
    rejected := false; BEGIN PERFORM public.mcp_studio_write(t, 'zztest-p3', NULL, 0); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
    IF NOT rejected THEN RAISE EXCEPTION '% allowed with no feed', t; END IF;
  END LOOP;
  rejected := false; BEGIN PERFORM public.mcp_studio_usage(feed_b, 7); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'usage of another owner''s feed was shown'; END IF;
  rejected := false; BEGIN PERFORM public.mcp_studio_result('remove_stories', feed_b, 'ok'); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'activity recorded on another owner''s feed'; END IF;

  -- 3. Nothing of B's can be read or changed by the saves the tools use.
  SELECT count(*) INTO n FROM public.topic_articles WHERE topic_id = feed_b; IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s Story pool'; END IF;
  SELECT count(*) INTO n FROM public.stories WHERE id = s_b; IF n <> 0 THEN RAISE EXCEPTION 'A can read B''s live story'; END IF;
  UPDATE public.topic_articles SET processing_status = 'discarded' WHERE id IN (b_pool) AND topic_id = feed_b; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION 'A can delete B''s pool story'; END IF;
  UPDATE public.stories SET status = 'archived', is_published = false WHERE id IN (s_b); GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION 'A can remove B''s live story'; END IF;
  UPDATE public.topics SET keywords = ARRAY['hijack'] WHERE id = feed_b; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION 'A can change B''s terms'; END IF;
  UPDATE public.topics SET is_archived = true WHERE id = feed_b; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION 'A can archive B''s feed'; END IF;
  UPDATE public.topic_automation_settings SET auto_illustrate_in_holiday = false WHERE topic_id = feed_b; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN RAISE EXCEPTION 'A can change B''s Autopilot'; END IF;
  rejected := false; BEGIN PERFORM public.rescore_articles_for_topic(feed_b); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'A can re-check B''s waiting stories'; END IF;
  rejected := false; BEGIN PERFORM public.create_topic_backup(feed_b, 'manual_pre_archive'); EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'A can back up B''s feed'; END IF;

  -- 4. A mixed list: the tool's own check finds only A's story, so it refuses; nothing has changed.
  SELECT count(*) INTO n FROM public.topic_articles WHERE topic_id = feed_a AND processing_status = 'new' AND id IN (a_pool, b_pool);
  IF n <> 1 THEN RAISE EXCEPTION 'mixed pool list not caught (% found)', n; END IF;
  SELECT count(*) INTO n FROM public.stories s JOIN public.topic_articles ta ON ta.id = s.topic_article_id WHERE ta.topic_id = feed_a AND s.status = 'published' AND s.is_published AND s.id IN (s_a, s_b);
  IF n <> 1 THEN RAISE EXCEPTION 'mixed live list not caught (% found)', n; END IF;
  EXECUTE 'RESET ROLE';
  IF (SELECT count(*) FROM public.topic_articles WHERE id IN (a_pool, b_pool) AND processing_status = 'new') <> 2
     OR (SELECT count(*) FROM public.stories WHERE id IN (s_a, s_b) AND is_published) <> 2 THEN RAISE EXCEPTION 'something changed before any write'; END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- 5. Coverage save and re-check on A's own feed.
  UPDATE public.topics SET keywords = ARRAY['design'], negative_keywords = ARRAY['football','crypto'], updated_at = now() WHERE id = feed_a; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot save own terms'; END IF;
  PERFORM public.rescore_articles_for_topic(feed_a);

  -- 6. Live removal (the Desk's Remove from feed): archived, and not back in the Story pool.
  UPDATE public.stories SET status = 'archived', is_published = false, updated_at = now() WHERE id IN (s_a); GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot remove own live story'; END IF;
  SELECT count(*) INTO n FROM public.topic_articles WHERE id = a_live AND processing_status = 'new';
  IF n <> 0 THEN RAISE EXCEPTION 'removed live story went back to the Story pool'; END IF;
  SELECT count(*) INTO n FROM public.stories WHERE id = s_a AND status = 'archived' AND NOT is_published;
  IF n <> 1 THEN RAISE EXCEPTION 'removed live story is not archived'; END IF;

  -- 7. Pool deletion (the Desk's Delete): discarded and kept out of future gathers.
  UPDATE public.topic_articles SET processing_status = 'discarded', updated_at = now() WHERE id IN (a_pool) AND topic_id = feed_a; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot delete own pool story'; END IF;
  EXECUTE 'RESET ROLE';
  SELECT count(*) INTO n FROM public.discarded_articles d JOIN public.topic_articles ta ON ta.topic_id = d.topic_id
    JOIN public.shared_article_content s ON s.id = ta.shared_content_id AND s.normalized_url = d.normalized_url WHERE ta.id = a_pool;
  IF n <> 1 THEN RAISE EXCEPTION 'deleted pool story is not kept out of future gathers'; END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- 8. Autopilot pictures off on A's own feed.
  UPDATE public.topic_automation_settings SET auto_illustrate_in_holiday = false, auto_illustrate_enabled = false WHERE topic_id = feed_a; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot switch own Autopilot pictures off'; END IF;

  -- 9. Archive: backed up, archived, private throughout, and the connection can no longer change it.
  PERFORM public.create_topic_backup(feed_a, 'manual_pre_archive');
  UPDATE public.topics SET deletion_protected = false, is_archived = true, archived_at = now() WHERE id = feed_a; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot archive own feed'; END IF;
  PERFORM public.mcp_studio_result('archive_feed', feed_a, 'ok');
  rejected := false; BEGIN PERFORM public.mcp_studio_write('update_coverage', 'zztest-p3', feed_a, 0); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'archived feed still accepts changes'; END IF;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM public.topic_backups WHERE topic_id = feed_a) THEN RAISE EXCEPTION 'archive took no backup'; END IF;
  IF EXISTS (SELECT 1 FROM public.topics WHERE id IN (feed_a, feed_b) AND is_public) THEN RAISE EXCEPTION 'a feed became public'; END IF;
  IF EXISTS (SELECT 1 FROM public.stories WHERE id = s_b AND NOT is_published) OR EXISTS (SELECT 1 FROM public.topics WHERE id = feed_b AND (is_archived OR keywords <> ARRAY['design'])) THEN RAISE EXCEPTION 'B''s feed changed'; END IF;

  RAISE EXCEPTION 'zztest_success_rollback';
 EXCEPTION WHEN others THEN
  EXECUTE 'RESET ROLE';
  IF sqlerrm <> 'zztest_success_rollback' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'Studio Phase 3 checks passed (9 groups); all fixtures rolled back';
END $test$;
