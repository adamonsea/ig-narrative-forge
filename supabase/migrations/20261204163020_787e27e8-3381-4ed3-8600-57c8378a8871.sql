DO $m$ DECLARE d text; BEGIN
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p WHERE p.proname = 'agency_overview' AND p.pronamespace = 'public'::regnamespace;
  IF position('''archived'', coalesce(t.is_archived,false),' IN d) = 0 THEN RAISE EXCEPTION 'agency_overview shape changed'; END IF;
  d := replace(d, '''archived'', coalesce(t.is_archived,false),',
    '''archived'', coalesce(t.is_archived,false), ''live'', (coalesce(t.is_public,false) AND coalesce(t.is_active,false) AND NOT coalesce(t.is_archived,false)),');
  EXECUTE d;
END $m$;