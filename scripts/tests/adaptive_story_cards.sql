-- Real settings validation and tenant checks; no accounts or production stories are changed.
DO $test$
DECLARE
  a uuid; b uuid; owner_id uuid; other_id uuid; changed integer;
BEGIN
  BEGIN
    SELECT t.created_by INTO owner_id FROM public.topics t WHERE t.created_by IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=t.created_by AND r.role='admin') LIMIT 1;
    SELECT created_by INTO other_id FROM public.topics WHERE created_by IS NOT NULL AND created_by <> owner_id LIMIT 1;
    IF owner_id IS NULL OR other_id IS NULL THEN RAISE EXCEPTION 'Two existing owners are required'; END IF;
    INSERT INTO public.topics(name,slug,created_by,is_public,is_active)
    VALUES ('zztest Adaptive A','zztest-adaptive-a-'||gen_random_uuid(),owner_id,false,true) RETURNING id INTO a;
    INSERT INTO public.topics(name,slug,created_by,is_public,is_active)
    VALUES ('zztest Adaptive B','zztest-adaptive-b-'||gen_random_uuid(),other_id,false,true) RETURNING id INTO b;
    IF NOT EXISTS (SELECT 1 FROM public.topics WHERE id=a AND story_adaptive_min_cards=2 AND story_adaptive_max_cards=5) THEN
      RAISE EXCEPTION 'Default Adaptive bounds differ from two/five'; END IF;
    BEGIN
      UPDATE public.topics SET story_adaptive_min_cards=1 WHERE id=a;
      RAISE EXCEPTION 'Minimum below two was accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
    BEGIN
      UPDATE public.topics SET story_adaptive_max_cards=13 WHERE id=a;
      RAISE EXCEPTION 'Maximum above twelve was accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
    BEGIN
      UPDATE public.topics SET story_adaptive_min_cards=6,story_adaptive_max_cards=5 WHERE id=a;
      RAISE EXCEPTION 'Reversed limits were accepted';
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
    SET LOCAL ROLE authenticated;
    UPDATE public.topics SET story_length='adaptive',story_adaptive_min_cards=3,story_adaptive_max_cards=4 WHERE id=a;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> 1 THEN RAISE EXCEPTION 'Owner cannot save own bounds'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.topics WHERE id=a AND story_adaptive_min_cards=3 AND story_adaptive_max_cards=4) THEN
      RAISE EXCEPTION 'Saved bounds did not read back'; END IF;
    UPDATE public.topics SET story_adaptive_min_cards=4,story_adaptive_max_cards=4 WHERE id=b;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> 0 THEN RAISE EXCEPTION 'Owner changed another tenant bounds'; END IF;
    UPDATE public.topics SET story_length='brief' WHERE id=a;
    UPDATE public.topics SET story_length='adaptive' WHERE id=a;
    IF NOT EXISTS (SELECT 1 FROM public.topics WHERE id=a AND story_adaptive_min_cards=3 AND story_adaptive_max_cards=4) THEN
      RAISE EXCEPTION 'Switching writing mode lost saved bounds'; END IF;
    RAISE EXCEPTION 'zztest_adaptive_rollback_success';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'zztest_adaptive_rollback_success' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'PASS: defaults, bounds, ordering, owner save/read-back, tenant isolation and retained settings. Fixtures rolled back.';
END $test$;