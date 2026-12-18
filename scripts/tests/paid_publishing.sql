-- Paid-publishing gate and Billing exempt switch. Simulated sign-ins, zztest feeds, everything rolls back.
-- Uses the per-account billing_enforce_test switch, so the global flag is never touched.
-- Passes when it ends with PAID_PUBLISHING_SQL_PASS <n>.
DO $test$
DECLARE
  owner_x uuid; owner_paid uuid; super uuid; feed_x uuid; feed_p uuid; v jsonb; n integer; before_n integer;
  passed integer := 0;
BEGIN
  SELECT user_id INTO super FROM public.user_roles WHERE role = 'superadmin' LIMIT 1;
  SELECT s.user_id INTO owner_paid FROM public.subscribers s
    WHERE s.subscribed AND s.plan IN ('pro','starter','team') AND (s.current_period_end IS NULL OR s.current_period_end > now())
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = s.user_id AND r.role IN ('admin','superadmin')) LIMIT 1;
  SELECT u.id INTO owner_x FROM auth.users u
    WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role IN ('admin','superadmin'))
      AND NOT EXISTS (SELECT 1 FROM public.subscribers s WHERE s.user_id = u.id AND s.subscribed)
      AND NOT EXISTS (SELECT 1 FROM public.agency_members m WHERE m.user_id = u.id)
    ORDER BY u.created_at LIMIT 1;
  IF super IS NULL OR owner_paid IS NULL OR owner_x IS NULL THEN RAISE EXCEPTION 'needs a super admin, a paying account and an ordinary account'; END IF;

  -- Private zztest feeds, made before enforcement is switched on for these accounts.
  INSERT INTO public.topics(name, slug, created_by, topic_type, region, is_public, is_active)
    VALUES ('zztest gate X', 'zztest-gate-x-' || left(gen_random_uuid()::text, 8), owner_x, 'regional', 'Zztest Town', false, false) RETURNING id INTO feed_x;
  INSERT INTO public.topics(name, slug, created_by, topic_type, region, is_public, is_active)
    VALUES ('zztest gate P', 'zztest-gate-p-' || left(gen_random_uuid()::text, 8), owner_paid, 'regional', 'Zztest Town', false, false) RETURNING id INTO feed_p;
  INSERT INTO public.user_credits(user_id, billing_exempt, billing_enforce_test) VALUES (owner_x, false, false)
    ON CONFLICT (user_id) DO UPDATE SET billing_exempt = false, billing_enforce_test = false;
  INSERT INTO public.user_credits(user_id, billing_exempt, billing_enforce_test) VALUES (owner_paid, false, true)
    ON CONFLICT (user_id) DO UPDATE SET billing_exempt = false, billing_enforce_test = true;

  PERFORM set_config('request.jwt.claim.sub', owner_x::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_x, 'role', 'authenticated')::text, true);

  -- 1. Not exempt, not paid, enforcement off: publishes.
  IF public.billing_enforced() THEN RAISE EXCEPTION 'global enforcement is on; this check assumes it is off'; END IF;
  v := public.set_topic_distribution(feed_x, 'is_public', true);
  IF NOT coalesce((v->>'success')::boolean, false) THEN RAISE EXCEPTION 'blocked with enforcement off: %', v; END IF;
  PERFORM public.set_topic_distribution(feed_x, 'is_public', false); passed := passed + 1;

  -- 2. Same account, enforcement on: refused by the guarded call.
  UPDATE public.user_credits SET billing_enforce_test = true WHERE user_id = owner_x;
  v := public.set_topic_distribution(feed_x, 'is_public', true);
  IF v->>'error' IS DISTINCT FROM 'pro_required' THEN RAISE EXCEPTION 'not refused by the guarded call: %', v; END IF; passed := passed + 1;

  -- 3. ...and by a direct save.
  BEGIN
    UPDATE public.topics SET is_public = true, is_active = true WHERE id = feed_x;
    RAISE EXCEPTION 'direct save was not refused';
  EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;
  IF (SELECT is_public FROM public.topics WHERE id = feed_x) THEN RAISE EXCEPTION 'feed went public'; END IF;

  -- 4. Taking a feed offline is never blocked.
  v := public.set_topic_distribution(feed_x, 'is_public', false);
  IF NOT coalesce((v->>'success')::boolean, false) THEN RAISE EXCEPTION 'switching off was blocked: %', v; END IF; passed := passed + 1;

  -- 5. Not a super admin (plain account, then an ordinary admin): the exempt switch is refused, nothing changes.
  SELECT count(*) INTO before_n FROM public.billing_exempt_changes;
  BEGIN
    PERFORM public.admin_set_billing_exempt(owner_x, true);
    RAISE EXCEPTION 'plain account flipped the switch';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.user_roles SET role = 'admin' WHERE user_id = owner_x;
  BEGIN
    PERFORM public.admin_set_billing_exempt(owner_x, true);
    RAISE EXCEPTION 'ordinary admin flipped the switch';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.user_roles SET role = 'user' WHERE user_id = owner_x;
  SELECT count(*) INTO n FROM public.billing_exempt_changes;
  IF n <> before_n OR (SELECT billing_exempt FROM public.user_credits WHERE user_id = owner_x) THEN RAISE EXCEPTION 'refused call changed something'; END IF;
  BEGIN
    PERFORM public.admin_customer_directory('zztest');
    RAISE EXCEPTION 'plain account read the customers directory';
  EXCEPTION WHEN insufficient_privilege THEN passed := passed + 1; END;

  -- 6. Super admin flips it: flag changes, one audit line with who and when.
  PERFORM set_config('request.jwt.claim.sub', super::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', super, 'role', 'authenticated')::text, true);
  v := public.admin_set_billing_exempt(owner_x, true);
  SELECT count(*) INTO n FROM public.billing_exempt_changes WHERE user_id = owner_x AND exempt AND changed_by = super AND created_at = (v->>'exempt_changed_at')::timestamptz;
  IF n <> 1 OR NOT (SELECT billing_exempt FROM public.user_credits WHERE user_id = owner_x) THEN RAISE EXCEPTION 'switch or audit line missing'; END IF;
  v := public.admin_customer_directory('zztest gate x');
  IF NOT (v->0->>'billing_exempt')::boolean OR v->0->>'exempt_changed_by' IS NULL OR v->0->>'exempt_changed_at' IS NULL THEN RAISE EXCEPTION 'directory does not show the change: %', v->0; END IF;
  passed := passed + 1;

  -- 7. Exempt account, enforcement on: publishes, by the guarded call and by a direct save.
  PERFORM set_config('request.jwt.claim.sub', owner_x::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_x, 'role', 'authenticated')::text, true);
  v := public.set_topic_distribution(feed_x, 'is_public', true);
  IF NOT coalesce((v->>'success')::boolean, false) THEN RAISE EXCEPTION 'exempt account blocked: %', v; END IF;
  UPDATE public.topics SET rss_enabled = true WHERE id = feed_x; passed := passed + 1;

  -- 8. Paid account, enforcement on, not exempt: publishes.
  PERFORM set_config('request.jwt.claim.sub', owner_paid::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_paid, 'role', 'authenticated')::text, true);
  v := public.set_topic_distribution(feed_p, 'is_public', true);
  IF NOT coalesce((v->>'success')::boolean, false) THEN RAISE EXCEPTION 'paid account blocked: %', v; END IF; passed := passed + 1;

  RAISE EXCEPTION 'zztest_success_rollback:%', passed;
EXCEPTION WHEN others THEN
  IF sqlerrm NOT LIKE 'zztest_success_rollback:%' THEN RAISE; END IF;
  RAISE EXCEPTION 'PAID_PUBLISHING_SQL_PASS %', split_part(sqlerrm, ':', 2);
END
$test$;
