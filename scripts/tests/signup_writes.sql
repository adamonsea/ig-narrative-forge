-- Sign-up rows are written only by the server. Run as one statement; it always ends by raising
-- its result, so everything is rolled back. Uses the private test feed only.
DO $$
DECLARE ok int := 0; v_topic uuid; v_owner uuid;
BEGIN
  SELECT id, created_by INTO v_topic, v_owner FROM topics WHERE name ILIKE 'zztest social%' LIMIT 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO topic_newsletter_signups (topic_id, email, notification_type, frequency) VALUES (v_topic, 'zztest@example.invalid', 'weekly', 'weekly'); RAISE EXCEPTION 'FAIL: owner insert allowed'; EXCEPTION WHEN insufficient_privilege THEN ok := ok + 1; END;
  BEGIN UPDATE topic_newsletter_signups SET is_active = false WHERE topic_id = v_topic; RAISE EXCEPTION 'FAIL: owner update allowed'; EXCEPTION WHEN insufficient_privilege THEN ok := ok + 1; END;
  BEGIN DELETE FROM topic_newsletter_signups WHERE topic_id = v_topic; RAISE EXCEPTION 'FAIL: owner delete allowed'; EXCEPTION WHEN insufficient_privilege THEN ok := ok + 1; END;
  PERFORM count(*) FROM topic_newsletter_signups WHERE topic_id = v_topic; ok := ok + 1; -- owner can still read
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  BEGIN INSERT INTO topic_newsletter_signups (topic_id, email, notification_type, frequency) VALUES (v_topic, 'zztest@example.invalid', 'weekly', 'weekly'); RAISE EXCEPTION 'FAIL: visitor insert allowed'; EXCEPTION WHEN insufficient_privilege THEN ok := ok + 1; END;
  BEGIN UPDATE topic_newsletter_signups SET is_active = false WHERE topic_id = v_topic; RAISE EXCEPTION 'FAIL: visitor update allowed'; EXCEPTION WHEN insufficient_privilege THEN ok := ok + 1; END;
  BEGIN DELETE FROM topic_newsletter_signups WHERE topic_id = v_topic; RAISE EXCEPTION 'FAIL: visitor delete allowed'; EXCEPTION WHEN insufficient_privilege THEN ok := ok + 1; END;
  RESET ROLE;
  SET LOCAL ROLE service_role; -- the role the sign-up functions save with
  INSERT INTO topic_newsletter_signups (topic_id, email, notification_type, frequency) VALUES (v_topic, 'zztest@example.invalid', 'weekly', 'weekly');
  UPDATE topic_newsletter_signups SET is_active = false WHERE topic_id = v_topic AND email = 'zztest@example.invalid'; ok := ok + 1;
  RESET ROLE;
  RAISE EXCEPTION 'RESULT: % of 8 passed (rolled back)', ok;
END $$;
