-- Agency accounts: separation, guarded credit changes, spend order, pause. Two zztest agencies
-- with two ordinary owners as staff (simulated JWT claims). Everything rolls back.
DO $test$
DECLARE
  u_a uuid; u_b uuid; ag_a uuid; ag_b uuid; f_a uuid; f_b uuid; f_own uuid; passed int := 0; v jsonb; n int; r text;
BEGIN
  SELECT jsonb_agg(id ORDER BY id) INTO v FROM (
    SELECT DISTINCT t.created_by id FROM public.topics t WHERE t.created_by IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.user_roles r WHERE r.user_id = t.created_by AND r.role IN ('admin','superadmin')) ORDER BY 1 LIMIT 2) x;
  u_a := (v->>0)::uuid; u_b := (v->>1)::uuid;

  -- Admin/system context (no JWT): create agencies, staff, feeds.
  ag_a := public.agency_create('zztest Agency A', 'GBP', NULL, true);
  ag_b := public.agency_create('zztest Agency B', 'SEK', NULL, true);
  INSERT INTO public.agency_members(agency_id, user_id, role) VALUES (ag_a, u_a, 'admin'), (ag_b, u_b, 'staff');
  -- Feed created by agency A's admin joins agency A automatically.
  INSERT INTO public.topics(name, slug, created_by, topic_type, is_public, is_active)
    VALUES ('zztest agency feed A', 'zztest-ag-a-' || left(gen_random_uuid()::text, 8), u_a, 'keyword', false, true) RETURNING id INTO f_a;
  IF NOT EXISTS (SELECT 1 FROM public.agency_feeds WHERE topic_id = f_a AND agency_id = ag_a) THEN RAISE EXCEPTION 'auto-join failed'; END IF; passed := passed + 1;
  INSERT INTO public.topics(name, slug, created_by, topic_type, is_public, is_active)
    VALUES ('zztest agency feed B', 'zztest-ag-b-' || left(gen_random_uuid()::text, 8), u_b, 'keyword', false, true) RETURNING id INTO f_b;
  DELETE FROM public.agency_feeds WHERE topic_id = f_b;
  PERFORM public.agency_credit_topup(ag_a, 1000, 'invoice', 'invoice:zztest-1', 100, 'GBP', NULL, 'INV-1', NULL);
  PERFORM public.agency_credit_topup(ag_a, 1000, 'invoice', 'invoice:zztest-1', 100, 'GBP', NULL, 'INV-1', NULL);
  IF (SELECT pot_balance FROM public.agencies WHERE id = ag_a) <> 1000 THEN RAISE EXCEPTION 'top-up not idempotent'; END IF; passed := passed + 1;

  -- Staff of A.
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', u_a::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', u_a, 'role', 'authenticated')::text, true);
  IF NOT public.can_manage_topic(f_a) THEN RAISE EXCEPTION 'A staff cannot manage A feed'; END IF;
  IF public.can_manage_topic(f_b) THEN RAISE EXCEPTION 'A staff can manage B feed'; END IF; passed := passed + 1;
  BEGIN PERFORM public.agency_overview(ag_b); RAISE EXCEPTION 'A read B'; EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  BEGIN PERFORM public.agency_allocate(ag_b, NULL, f_b, 1); RAISE EXCEPTION 'A moved B credits'; EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  BEGIN PERFORM public.agency_allocate(ag_a, NULL, f_b, 1); RAISE EXCEPTION 'A moved into B feed'; EXCEPTION WHEN others THEN IF sqlerrm NOT LIKE '%not in this agency%' THEN RAISE; END IF; passed := passed + 1; END;
  BEGIN PERFORM public.agency_credit_topup(ag_a, 10, 'invoice', 'invoice:zz-staff', NULL, NULL, NULL, NULL, NULL); RAISE EXCEPTION 'staff topped up'; EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  BEGIN PERFORM public.agency_set_hold(ag_a, false, NULL); RAISE EXCEPTION 'staff lifted hold'; EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  BEGIN PERFORM public.agency_allocate(ag_a, NULL, f_a, -5); RAISE EXCEPTION 'negative allowed'; EXCEPTION WHEN others THEN IF sqlerrm NOT LIKE '%positive%' THEN RAISE; END IF; passed := passed + 1; END;
  BEGIN PERFORM public.agency_allocate(ag_a, NULL, f_a, 5000); RAISE EXCEPTION 'over-allocation allowed'; EXCEPTION WHEN others THEN IF sqlerrm NOT LIKE '%Not enough%' THEN RAISE; END IF; passed := passed + 1; END;
  PERFORM public.agency_allocate(ag_a, NULL, f_a, 10);
  BEGIN PERFORM public.agency_spend(f_a, 1, 'zz', 'rewrite'); RAISE EXCEPTION 'client spend allowed'; EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  -- Agency admin invites; staff (B) cannot invite into A.
  PERFORM public.agency_invite(ag_a, 'zztest-colleague@curatr.invalid', 'staff');
  PERFORM set_config('request.jwt.claim.sub', u_b::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.agency_invite(ag_b, 'zz@curatr.invalid', 'staff'); RAISE EXCEPTION 'staff invited'; EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  BEGIN PERFORM public.agency_invite(ag_a, 'zz@curatr.invalid', 'staff'); RAISE EXCEPTION 'B invited into A'; EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;

  -- System: spend uses included credits first, then allocation; full spend recorded below zero; then pauses.
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'service_role')::text, true);
  UPDATE public.agency_feeds SET allowance_balance = 3 WHERE topic_id = f_a;
  PERFORM public.agency_spend(f_a, 4, 'zz-1', 'picture');
  IF (SELECT allowance_balance FROM public.agency_feeds WHERE topic_id = f_a) <> 0 OR (SELECT allocation_balance FROM public.agency_feeds WHERE topic_id = f_a) <> 9 THEN RAISE EXCEPTION 'spend order wrong'; END IF; passed := passed + 1;
  PERFORM public.agency_spend(f_a, 4, 'zz-1', 'picture');
  IF (SELECT allocation_balance FROM public.agency_feeds WHERE topic_id = f_a) <> 9 THEN RAISE EXCEPTION 'spend not idempotent'; END IF; passed := passed + 1;
  PERFORM public.agency_spend(f_a, 17, 'zz-2', 'picture');
  IF (SELECT allocation_balance FROM public.agency_feeds WHERE topic_id = f_a) <> -8 THEN RAISE EXCEPTION 'full spend not recorded'; END IF;
  IF public.agency_feed_pause_reason(f_a) IS DISTINCT FROM 'agency_empty' THEN RAISE EXCEPTION 'not paused at zero'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.agency_alerts WHERE topic_id = f_a AND level = '100') THEN RAISE EXCEPTION 'no empty alert'; END IF; passed := passed + 1;
  -- Hold pauses; non-agency feed never paused.
  PERFORM public.agency_set_hold(ag_b, true, 'Invoice overdue');
  INSERT INTO public.agency_feeds(topic_id, agency_id, allowance_balance) VALUES (f_b, ag_b, 1000);
  IF public.agency_feed_pause_reason(f_b) IS DISTINCT FROM 'agency_hold' THEN RAISE EXCEPTION 'hold not pausing'; END IF; passed := passed + 1;
  SELECT id INTO f_own FROM public.topics WHERE id NOT IN (SELECT topic_id FROM public.agency_feeds) LIMIT 1;
  IF public.agency_feed_pause_reason(f_own) IS NOT NULL OR (public.agency_spend(f_own, 5, 'zz-x', 'rewrite')->>'agency')::boolean THEN RAISE EXCEPTION 'non-agency feed touched'; END IF; passed := passed + 1;
  -- Refund reverses only unspent credits; shortfall flagged.
  PERFORM public.agency_credit_topup(ag_b, 100, 'card', 'card:zz', 12, 'SEK', 'cs_test_zz', NULL, NULL);
  PERFORM public.agency_allocate(ag_b, NULL, f_b, 30);
  UPDATE public.agency_feeds SET allowance_balance = 0 WHERE topic_id = f_b;
  PERFORM public.agency_spend(f_b, 20, 'zz-b', 'rewrite');
  v := public.agency_reverse_topup(ag_b, 100, 'refund:zz');
  IF (v->>'shortfall')::int <> 20 OR (SELECT pot_balance FROM public.agencies WHERE id = ag_b) <> 0 OR (SELECT allocation_balance FROM public.agency_feeds WHERE topic_id = f_b) <> 0 THEN RAISE EXCEPTION 'refund wrong: %', v; END IF; passed := passed + 1;
  -- Unpaid subscription pauses.
  PERFORM public.agency_set_billing(ag_a, 'cus_zz', 'sub_zz', 'past_due', now(), now(), 1);
  IF public.agency_feed_pause_reason(f_a) IS DISTINCT FROM 'agency_unpaid' THEN RAISE EXCEPTION 'unpaid not pausing'; END IF; passed := passed + 1;

  RAISE EXCEPTION 'zztest_success_rollback:%', passed;
EXCEPTION WHEN others THEN
  IF sqlerrm NOT LIKE 'zztest_success_rollback:%' THEN RAISE; END IF;
  RAISE EXCEPTION 'AGENCY_SQL_PASS %', split_part(sqlerrm, ':', 2);
END
$test$;
