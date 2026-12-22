DO $test$
DECLARE f uuid; owner_id uuid; previous_claims text := current_setting('request.jwt.claims',true); previous_role text := current_setting('request.jwt.claim.role',true); n integer := 0;
BEGIN
  IF has_function_privilege('anon','public.admin_social_trials()','EXECUTE') OR has_function_privilege('authenticated','public.admin_social_trials()','EXECUTE') OR has_function_privilege('authenticated','public.admin_set_social_trial(uuid,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Browser roles have direct access'; END IF;
  IF NOT has_function_privilege('service_role','public.admin_social_trials()','EXECUTE') OR NOT has_function_privilege('service_role','public.admin_set_social_trial(uuid,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Internal access missing'; END IF;
  SELECT created_by INTO owner_id FROM public.topics WHERE created_by IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=topics.created_by AND role IN ('admin','superadmin')) LIMIT 1;
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Ordinary owner required'; END IF;
  BEGIN
    PERFORM set_config('request.jwt.claim.role','service_role',true);
    PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
    INSERT INTO public.topics(name,slug,created_by,topic_type,region,is_public,is_active) VALUES ('zztest trial access','zztest-trial-'||left(gen_random_uuid()::text,8),owner_id,'regional','Zztest Town',false,false) RETURNING id INTO f;
    IF NOT public.admin_set_social_trial(f,true) THEN RAISE EXCEPTION 'Enable failed'; END IF;
    IF public.admin_set_social_trial(f,false) THEN RAISE EXCEPTION 'Disable failed'; END IF;
    PERFORM set_config('request.jwt.claim.role','authenticated',true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
    BEGIN UPDATE public.topics SET social_sources_enabled=true WHERE id=f; RAISE EXCEPTION 'Owner self-enabled'; EXCEPTION WHEN insufficient_privilege THEN n:=n+1; END;
    BEGIN PERFORM public.admin_social_trials(); RAISE EXCEPTION 'Owner read list'; EXCEPTION WHEN insufficient_privilege THEN n:=n+1; END;
    BEGIN PERFORM public.admin_set_social_trial(f,true); RAISE EXCEPTION 'Owner enabled through RPC'; EXCEPTION WHEN insufficient_privilege THEN n:=n+1; END;
    IF n<>3 THEN RAISE EXCEPTION 'Expected three refusals'; END IF;
    RAISE EXCEPTION 'zztest rollback' USING ERRCODE='ZX001';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
  END;
  PERFORM set_config('request.jwt.claim.role',coalesce(previous_role,''),true);
  PERFORM set_config('request.jwt.claims',coalesce(previous_claims,'{}'),true);
  RAISE NOTICE 'PASS: browser grants, service access, enable/disable and three owner refusals; test feed rolled back';
END $test$;
