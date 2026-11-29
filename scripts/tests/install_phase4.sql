-- Transactional Phase 4 checks. Every fixture rolls back; no production reader rows are removed.
DO $test$
DECLARE
  owner_ids uuid[];
  owner_a uuid;
  owner_b uuid;
  feed_a uuid;
  feed_b uuid;
  story_id uuid;
  stats jsonb;
  owner_view jsonb;
  other_view jsonb;
  metric text;
  n integer;
BEGIN
  SELECT array_agg(id) INTO owner_ids FROM (
    SELECT DISTINCT t.created_by AS id
    FROM public.topics t
    WHERE t.created_by IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles r
        WHERE r.user_id = t.created_by AND r.role IN ('admin', 'superadmin')
      )
    ORDER BY t.created_by
    LIMIT 2
  ) owners;
  owner_a := owner_ids[1];
  owner_b := owner_ids[2];
  IF owner_a IS NULL OR owner_b IS NULL THEN
    RAISE EXCEPTION 'Two ordinary feed owners are required';
  END IF;

  SELECT id INTO story_id FROM public.stories ORDER BY created_at DESC LIMIT 1;
  IF story_id IS NULL THEN RAISE EXCEPTION 'An existing story is required'; END IF;

  INSERT INTO public.topics(name, slug, created_by)
  VALUES ('Phase 4 test A', 'zztest-install-a-' || left(gen_random_uuid()::text, 8), owner_a)
  RETURNING id INTO feed_a;
  INSERT INTO public.topics(name, slug, created_by)
  VALUES ('Phase 4 test B', 'zztest-install-b-' || left(gen_random_uuid()::text, 8), owner_b)
  RETURNING id INTO feed_b;

  -- One engaged visitor with both events counts once. An older install is not new this week.
  INSERT INTO public.story_interactions(story_id, topic_id, visitor_id, interaction_type, is_internal)
  VALUES
    (story_id, feed_a, 'v_phase4_engaged', 'swipe', false),
    (story_id, feed_a, 'v_phase4_old', 'swipe', false),
    (story_id, feed_b, 'v_phase4_other_feed', 'swipe', false);
  INSERT INTO public.topic_engagement_metrics(topic_id, visitor_id, metric_type, created_at)
  VALUES
    (feed_a, 'v_phase4_engaged', 'pwa_installed', now()),
    (feed_a, 'v_phase4_engaged', 'pwa_launch', now()),
    (feed_a, 'v_phase4_engaged', 'pwa_shown', now()),
    (feed_a, 'v_phase4_engaged', 'pwa_install_clicked', now()),
    (feed_a, 'v_phase4_old', 'pwa_installed', now() - interval '8 days'),
    (feed_a, 'v_phase4_old', 'pwa_launch', now()),
    (feed_a, 'v_phase4_not_engaged', 'pwa_installed', now()),
    (feed_a, 'v_phase4_not_engaged', 'pwa_launch', now()),
    (feed_b, 'v_phase4_other_feed', 'pwa_launch', now());

  stats := public.topic_home_screen_stats(feed_a);
  IF (stats ->> 'total')::integer <> 2 THEN RAISE EXCEPTION 'Install events were not deduplicated or filtered: %', stats; END IF;
  IF (stats ->> 'week')::integer <> 1 THEN RAISE EXCEPTION 'Weekly installs are wrong: %', stats; END IF;
  IF (stats ->> 'shown')::integer <> 1 OR (stats ->> 'clicked')::integer <> 1 THEN RAISE EXCEPTION 'Funnel is wrong: %', stats; END IF;
  IF public.get_topic_install_count(feed_a) <> 2 THEN RAISE EXCEPTION 'Public install total differs from owner total'; END IF;
  IF public.get_topic_install_count(feed_b) <> 1 THEN RAISE EXCEPTION 'Feed B total leaked or is missing'; END IF;

  -- Every existing type plus pwa_launch satisfies the real constraint.
  FOREACH metric IN ARRAY ARRAY[
    'notification_enabled', 'pwa_installed', 'pwa_install_clicked',
    'pwa_ios_instructions_viewed', 'pwa_dismissed', 'pwa_shown', 'pwa_launch'
  ] LOOP
    INSERT INTO public.topic_engagement_metrics(topic_id, visitor_id, metric_type)
    VALUES (feed_a, 'v_phase4_constraint_' || metric, metric);
  END LOOP;
  SELECT COUNT(*) INTO n FROM public.topic_engagement_metrics
  WHERE topic_id = feed_a AND visitor_id LIKE 'v_phase4_constraint_%';
  IF n <> 7 THEN RAISE EXCEPTION 'Not all seven metric types were accepted: %', n; END IF;

  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', owner_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  owner_view := public.get_topic_readership(feed_a) -> 'home_screens';
  other_view := public.get_topic_readership(feed_b);
  IF (owner_view ->> 'total')::integer <> 2 THEN RAISE EXCEPTION 'Owner A cannot see feed A installs: %', owner_view; END IF;
  IF other_view IS NOT NULL THEN RAISE EXCEPTION 'Owner A can see feed B Readership'; END IF;

  PERFORM set_config('request.jwt.claim.sub', owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_b, 'role', 'authenticated')::text, true);
  other_view := public.get_topic_readership(feed_a);
  IF other_view IS NOT NULL THEN RAISE EXCEPTION 'Owner B can see feed A Readership'; END IF;
  owner_view := public.get_topic_readership(feed_b) -> 'home_screens';
  IF (owner_view ->> 'total')::integer <> 1 THEN RAISE EXCEPTION 'Owner B cannot see feed B installs: %', owner_view; END IF;

  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  IF public.get_topic_readership(feed_a) IS NOT NULL OR public.get_topic_readership(feed_b) IS NOT NULL THEN
    RAISE EXCEPTION 'Anonymous caller can see owner Readership';
  END IF;

  RAISE EXCEPTION 'zztest_success_rollback';
EXCEPTION WHEN others THEN
  IF sqlerrm <> 'zztest_success_rollback' THEN RAISE; END IF;
  RAISE NOTICE 'Install Phase 4 dedupe, engagement, weekly, constraint and tenant checks passed; all fixtures rolled back';
END
$test$;
