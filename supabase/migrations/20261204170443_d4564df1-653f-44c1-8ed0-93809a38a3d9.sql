CREATE OR REPLACE FUNCTION public.admin_archive_rows(p_table text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE out jsonb;
BEGIN
  IF NOT public.has_role((select auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  CASE p_table
    WHEN 'waitlist' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO out FROM public.waitlist x;
    WHEN 'waitlist_responses' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO out FROM public.waitlist_responses x;
    WHEN 'image_bench_results' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO out FROM public.image_bench_results x;
    WHEN 'ab_test_events' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO out FROM public.ab_test_events x;
    ELSE
      RAISE EXCEPTION 'Unknown archive';
  END CASE;
  RETURN out;
END $function$;
REVOKE EXECUTE ON FUNCTION public.admin_archive_rows(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_archive_rows(text) TO authenticated, service_role;