DO $fix$
DECLARE fn text;
BEGIN
  SELECT pg_get_functiondef('public.get_topic_readership(uuid)'::regprocedure) INTO fn;
  IF strpos(fn, 'UNION (SELECT sid FROM per WHERE source_clicks > 0 ORDER BY n DESC LIMIT 5)') = 0 THEN
    RAISE EXCEPTION 'Expected Readership ordering was not found';
  END IF;
  IF strpos(fn, 'LEFT JOIN per p ON p.story_id = c.sid') = 0 THEN
    RAISE EXCEPTION 'Expected Readership join was not found';
  END IF;
  fn := replace(fn, 'UNION (SELECT sid FROM per WHERE source_clicks > 0 ORDER BY n DESC LIMIT 5)', 'UNION (SELECT sid FROM per WHERE source_clicks > 0 ORDER BY source_clicks DESC LIMIT 5)');
  fn := replace(fn, 'LEFT JOIN per p ON p.story_id = c.sid', 'LEFT JOIN per p ON p.sid = c.sid');
  EXECUTE fn;
END
$fix$;