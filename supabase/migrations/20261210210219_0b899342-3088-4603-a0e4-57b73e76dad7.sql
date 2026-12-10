DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.set_story_pin(uuid,uuid,integer)'::regprocedure) INTO definition;
 IF position('p_hours NOT IN (1, 3, 24, 48, 168)' in definition) = 0 THEN RAISE EXCEPTION 'Unexpected pin validator; no changes applied'; END IF;
 definition := replace(definition, 'p_hours NOT IN (1, 3, 24, 48, 168)', 'p_hours NOT IN (1, 3, 12, 24, 48, 168)');
 definition := replace(definition, 'Pin length must be 1, 3, 24, 48 or 168 hours', 'Pin length must be 1, 3, 12, 24, 48 or 168 hours');
 EXECUTE definition;
END
$migration$;