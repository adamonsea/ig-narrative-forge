-- Real public RPC/RLS regression checks; every fixture is rolled back.
DO $test$
DECLARE a uuid; b uuid; private_feed uuid; owner_id uuid; result jsonb;
BEGIN
  BEGIN
    SELECT created_by INTO owner_id FROM public.topics WHERE created_by IS NOT NULL LIMIT 1;
    IF owner_id IS NULL THEN RAISE EXCEPTION 'An existing owner is required'; END IF;
    INSERT INTO public.topics(name,slug,created_by,is_public,is_active,events_enabled)
    VALUES ('zztest themes A','zztest-themes-a-'||gen_random_uuid(),owner_id,true,true,true) RETURNING id INTO a;
    INSERT INTO public.topics(name,slug,created_by,is_public,is_active,events_enabled)
    VALUES ('zztest themes B','zztest-themes-b-'||gen_random_uuid(),owner_id,true,true,true) RETURNING id INTO b;
    INSERT INTO public.topics(name,slug,created_by,is_public,is_active,events_enabled)
    VALUES ('zztest private themes','zztest-themes-private-'||gen_random_uuid(),owner_id,false,true,true) RETURNING id INTO private_feed;
    INSERT INTO public.topic_event_clusters(topic_id,name,tags,status) VALUES
      (a,'Awake',ARRAY['awake'],'active'),(a,'Sleeping',ARRAY['sleeping'],'active'),
      (a,'Not featured',ARRAY['suggested'],'suggested'),(a,'Dismissed',ARRAY['dismissed'],'dismissed'),
      (b,'Feed B',ARRAY['awake'],'active'),(private_feed,'Private',ARRAY['awake'],'active');
    INSERT INTO public.events(topic_id,title,start_date,end_date,start_time,status,tags)
    VALUES (a,'zztest running',public.london_today()-2,public.london_today()+2,'09:00','published',ARRAY['awake']),
      (a,'zztest future 1',public.london_today()+1,NULL,'09:00','published',ARRAY['awake']),
      (a,'zztest future 2',public.london_today()+2,NULL,NULL,'published',ARRAY['awake']),
      (a,'zztest pending',public.london_today()+1,NULL,NULL,'pending',ARRAY['awake']),
      (a,'zztest past',public.london_today()-1,NULL,NULL,'published',ARRAY['awake']),
      (a,'zztest sleep 1',public.london_today()+1,NULL,NULL,'published',ARRAY['sleeping']),
      (a,'zztest sleep 2',public.london_today()+1,NULL,NULL,'published',ARRAY['sleeping']),
      (a,'zztest sleep pending',public.london_today()+1,NULL,NULL,'pending',ARRAY['sleeping']);
    INSERT INTO public.events(topic_id,title,start_date,status,tags)
    SELECT tid,'zztest extra '||n,public.london_today()+1,'published',ARRAY['awake']
    FROM unnest(ARRAY[b,private_feed]) tid CROSS JOIN generate_series(1,3) n;
    PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
    SET LOCAL ROLE anon;
    result := public.get_public_event_themes(a);
    IF jsonb_array_length(result)<>1 OR result->0->>'name'<>'Awake' THEN
      RAISE EXCEPTION 'Only awake Featured groups should be public: %',result; END IF;
    IF (result->0->>'upcoming')::int<>3 THEN RAISE EXCEPTION 'Pending/past events counted or running event lost: %',result; END IF;
    IF result->0->'events'->0->>'start_date'<>public.london_today()::text THEN
      RAISE EXCEPTION 'Multi-day event did not use today'; END IF;
    IF jsonb_array_length(public.get_public_event_themes(b))<>1 THEN RAISE EXCEPTION 'Feed B own public group missing'; END IF;
    IF public.get_public_event_themes(private_feed)<>'[]'::jsonb THEN RAISE EXCEPTION 'Private theme leaked'; END IF;
    IF EXISTS (SELECT 1 FROM public.topic_event_clusters WHERE status<>'active') THEN RAISE EXCEPTION 'Undecided/dismissed decisions leaked'; END IF;
    RAISE EXCEPTION 'zztest_themes_rollback_success';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM<>'zztest_themes_rollback_success' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'PASS: three-event wake, two-event sleep, published-only, multi-day date, feed scoping, private-feed isolation and private decisions. Fixtures rolled back.';
END $test$;