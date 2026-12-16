-- Tracked links check: tags stay per feed, made-up tags store nothing, no owner or signed-out
-- caller reads the tables directly. Two zztest feeds for two ordinary owners (simulated JWT claims). Everything rolls back.
DO $test$
DECLARE
  owner_a uuid; owner_b uuid; feed_a uuid; feed_b uuid; slug_a text; slug_b text; old_b text;
  link_b uuid; real_feed uuid; real_link uuid; n integer; passed integer := 0; v jsonb;
  vid constant text := 'visitor_zztest_links_sql'; tag_b text;
BEGIN
  -- An existing feed that already has a link, owned by neither test owner.
  SELECT l.topic_id, l.id INTO real_feed, real_link FROM public.feed_links l ORDER BY l.created_at LIMIT 1;
  IF real_link IS NULL THEN RAISE EXCEPTION 'An existing tracked link is required'; END IF;
  SELECT jsonb_agg(id ORDER BY id) INTO v FROM (
    SELECT DISTINCT t.created_by id FROM public.topics t
    WHERE t.created_by IS NOT NULL
      AND t.created_by <> (SELECT created_by FROM public.topics WHERE id = real_feed)
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = t.created_by AND r.role IN ('admin','superadmin'))
      AND NOT EXISTS (SELECT 1 FROM public.agency_members m JOIN public.agency_feeds f ON f.agency_id = m.agency_id
                      WHERE m.user_id = t.created_by AND f.topic_id = real_feed)
    ORDER BY 1 LIMIT 2) x;
  owner_a := (v->>0)::uuid; owner_b := (v->>1)::uuid;
  IF owner_a IS NULL OR owner_b IS NULL THEN RAISE EXCEPTION 'Two ordinary feed owners are required'; END IF;

  slug_a := 'zztest-lnk-a-' || left(gen_random_uuid()::text, 8);
  slug_b := 'zztest-lnk-b-' || left(gen_random_uuid()::text, 8);
  old_b  := 'zztest-lnk-old-' || left(gen_random_uuid()::text, 8);
  INSERT INTO public.topics(name, slug, created_by, topic_type, region, is_public, is_active)
    VALUES ('zztest A', slug_a, owner_a, 'regional', 'Zztest Town', true, true) RETURNING id INTO feed_a;
  INSERT INTO public.topics(name, slug, created_by, topic_type, region, is_public, is_active)
    VALUES ('zztest B', slug_b, owner_b, 'regional', 'Zztest Town', true, true) RETURNING id INTO feed_b;
  -- Same tag as the existing link, on a second feed.
  INSERT INTO public.feed_links(topic_id, name, tag)
    SELECT feed_b, 'zztest link', tag FROM public.feed_links WHERE id = real_link RETURNING id INTO link_b;
  SELECT tag INTO tag_b FROM public.feed_links WHERE id = link_b;
  INSERT INTO public.topic_slug_history(old_slug, topic_id) VALUES (old_b, feed_b);

  -- 1. Same tag, second feed: the arrival lands on that feed's link only.
  PERFORM public.record_link_arrival(slug_b, tag_b, vid);
  SELECT count(*) INTO n FROM public.feed_link_arrivals WHERE visitor_id = vid AND link_id = link_b AND topic_id = feed_b;
  IF n <> 1 THEN RAISE EXCEPTION 'arrival not stored on the second feed (%)', n; END IF;
  SELECT count(*) INTO n FROM public.feed_link_arrivals WHERE visitor_id = vid AND link_id = real_link;
  IF n <> 0 THEN RAISE EXCEPTION 'arrival leaked to the other feed'; END IF; passed := passed + 1;

  -- 2. Once per reader per link per day.
  PERFORM public.record_link_arrival(slug_b, upper(tag_b), vid);
  SELECT count(*) INTO n FROM public.feed_link_arrivals WHERE visitor_id = vid;
  IF n <> 1 THEN RAISE EXCEPTION 'repeat arrival stored (%)', n; END IF; passed := passed + 1;

  -- 3. A tag registered on another feed, or made up, stores nothing.
  PERFORM public.record_link_arrival(slug_a, tag_b, vid);
  PERFORM public.record_link_arrival(slug_b, 'zzmadeup', vid);
  PERFORM public.record_link_arrival('zztest-no-such-feed', 'zzmadeup', vid);
  SELECT count(*) INTO n FROM public.feed_link_arrivals WHERE visitor_id = vid;
  IF n <> 1 THEN RAISE EXCEPTION 'unregistered tag stored (%)', n; END IF; passed := passed + 1;

  -- 4. A renamed feed's old handle counts for the same feed.
  PERFORM public.record_link_arrival(old_b, tag_b, vid || '_old');
  SELECT count(*) INTO n FROM public.feed_link_arrivals WHERE visitor_id = vid || '_old' AND link_id = link_b;
  IF n <> 1 THEN RAISE EXCEPTION 'old handle did not count'; END IF; passed := passed + 1;

  -- 5. Owner A: cannot read links or arrivals, or add a link, directly (reads go through guarded functions).
  PERFORM set_config('request.jwt.claim.sub', owner_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_a, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    SELECT count(*) INTO n FROM public.feed_links;
    RAISE EXCEPTION 'another owner can read links';
  EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  BEGIN
    SELECT count(*) INTO n FROM public.feed_link_arrivals;
    RAISE EXCEPTION 'another owner can read arrivals';
  EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  BEGIN
    INSERT INTO public.feed_links(topic_id, name, tag) VALUES (feed_a, 'zztest', 'zztest');
    RAISE EXCEPTION 'owner can write links directly';
  EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  -- 6. Owner B's own visit to their feed is not an arrival; a reader's is (checked in 1).
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', owner_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_b, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.record_link_arrival(slug_b, tag_b, vid || '_owner');
  EXECUTE 'RESET ROLE';
  SELECT count(*) INTO n FROM public.feed_link_arrivals WHERE visitor_id = vid || '_owner';
  IF n <> 0 THEN RAISE EXCEPTION 'owner counted as an arrival'; END IF; passed := passed + 1;

  -- 7. Signed-out callers cannot read either table.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    SELECT count(*) INTO n FROM public.feed_links;
    RAISE EXCEPTION 'signed-out caller can read links';
  EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  BEGIN
    SELECT count(*) INTO n FROM public.feed_link_arrivals;
    RAISE EXCEPTION 'signed-out caller can read arrivals';
  EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  EXECUTE 'RESET ROLE';

  RAISE EXCEPTION 'zztest_success_rollback:%', passed;
EXCEPTION WHEN others THEN
  IF sqlerrm NOT LIKE 'zztest_success_rollback:%' THEN RAISE; END IF;
  RAISE EXCEPTION 'TRACKED_LINKS_SQL_PASS %', split_part(sqlerrm, ':', 2);
END
$test$;
