DO $test$
DECLARE f uuid; s uuid; owner_id uuid; response jsonb; checks integer := 0;
BEGIN
  SELECT id, created_by INTO f, owner_id FROM public.topics WHERE slug='zztest-gather-benchmark' AND NOT is_public;
  SELECT ts.source_id INTO s FROM public.topic_sources ts JOIN public.content_sources cs ON cs.id=ts.source_id WHERE ts.topic_id=f AND ts.is_active AND cs.is_active LIMIT 1;
  IF f IS NULL OR s IS NULL THEN RAISE EXCEPTION 'Private test fixtures missing'; END IF;
  BEGIN
    UPDATE public.topics SET is_archived=false WHERE id=f;
    DELETE FROM public.manual_gathers WHERE topic_id=f;
    PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000099',true);
    PERFORM set_config('request.jwt.claim.role','authenticated',true);
    PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000099","role":"authenticated"}',true);
    BEGIN PERFORM public.request_manual_source_gather(f,s,'news'); RAISE EXCEPTION 'Stranger request accepted'; EXCEPTION WHEN insufficient_privilege THEN checks:=checks+1; END;
    BEGIN PERFORM public.get_gather_status(f); RAISE EXCEPTION 'Stranger status exposed'; EXCEPTION WHEN insufficient_privilege THEN checks:=checks+1; END;
    PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
    BEGIN PERFORM public.request_manual_source_gather(f,'00000000-0000-4000-8000-000000000001','news'); RAISE EXCEPTION 'Unlinked source accepted'; EXCEPTION WHEN insufficient_privilege THEN checks:=checks+1; END;
    response:=public.request_manual_source_gather(f,s,'news');
    IF response->>'ok'<>'true' THEN RAISE EXCEPTION 'Owner request refused'; END IF; checks:=checks+1;
    response:=public.get_gather_status(f);
    IF response->>'source_id'<>s::text OR response->>'status'<>'queued' THEN RAISE EXCEPTION 'Source scope lost'; END IF; checks:=checks+1;
    response:=public.request_manual_gather(f);
    IF response->>'ok'<>'false' THEN RAISE EXCEPTION 'Whole-feed bypass accepted'; END IF; checks:=checks+1;
    UPDATE public.manual_gathers SET status='done', finished_at=now() WHERE topic_id=f;
    response:=public.request_manual_source_gather(f,s,'news');
    IF response->>'ok'<>'false' OR response->>'reason'<>'cooldown' THEN RAISE EXCEPTION 'Cooldown bypass'; END IF; checks:=checks+1;
    IF has_function_privilege('anon','public.request_manual_source_gather(uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.enqueue_manual_gather(uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.claim_manual_gathers(uuid,interval,integer)','EXECUTE') THEN RAISE EXCEPTION 'Queue internals exposed'; END IF; checks:=checks+1;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback test fixtures';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'Manual source Gather: % checks passed; all fixture writes rolled back',checks;
  END;
END $test$;