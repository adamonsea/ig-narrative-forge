DO $do$
DECLARE d text; n text;
BEGIN
  -- Dashboard feed card: email subscriber = active and confirmed; notification reader = one device.
  d := pg_get_functiondef('public.get_dashboard_feed_cards(uuid)'::regprocedure);
  n := regexp_replace(d,
    $p$COUNT\(\*\) FILTER \(WHERE push_subscription IS NULL\), COUNT\(\*\) FILTER \(WHERE push_subscription IS NOT NULL\),\s+COUNT\(\*\) FILTER \(WHERE created_at >= v_week_start\)$p$,
    $r$COUNT(*) FILTER (WHERE push_subscription IS NULL AND email_verified), COUNT(DISTINCT push_subscription->>'endpoint') FILTER (WHERE push_subscription IS NOT NULL),
           (COUNT(*) FILTER (WHERE push_subscription IS NULL AND email_verified AND created_at >= v_week_start) + COUNT(DISTINCT push_subscription->>'endpoint') FILTER (WHERE push_subscription IS NOT NULL AND created_at >= v_week_start))$r$);
  IF n = d THEN RAISE EXCEPTION 'get_dashboard_feed_cards: counting lines not found'; END IF;
  EXECUTE n;

  -- Owner figures: a device counts once, however many types it has on. Emails were already confirmed-only.
  d := pg_get_functiondef('public.topic_reader_metrics(uuid,date,date)'::regprocedure);
  n := replace(d,
    $p$(SELECT COUNT(*) FROM topic_newsletter_signups s$p$,
    $r$(SELECT COUNT(*) FILTER (WHERE s.push_subscription IS NULL) + COUNT(DISTINCT s.push_subscription->>'endpoint') FILTER (WHERE s.push_subscription IS NOT NULL) FROM topic_newsletter_signups s$r$);
  IF n = d THEN RAISE EXCEPTION 'topic_reader_metrics: sign-up count not found'; END IF;
  EXECUTE n;
END $do$;

-- Sign-up rows are written only by the server. Reading, the policies and the service role are unchanged.
REVOKE INSERT, UPDATE, DELETE ON public.topic_newsletter_signups FROM anon, authenticated;