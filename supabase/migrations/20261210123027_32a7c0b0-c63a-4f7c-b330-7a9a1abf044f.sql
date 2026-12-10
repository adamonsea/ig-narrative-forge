CREATE OR REPLACE FUNCTION public.cleanup_old_system_logs()
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE deleted_count INTEGER;
BEGIN
  DELETE FROM system_logs WHERE created_at < NOW() - INTERVAL '30 days';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  INSERT INTO system_logs (level, message, context, function_name)
  VALUES ('info', 'Automated cleanup of old system logs',
    jsonb_build_object('deleted_count', deleted_count, 'retention_days', 30), 'cleanup_old_system_logs');
END;
$function$;

CREATE OR REPLACE FUNCTION public.cleanup_old_scraped_urls()
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE deleted_count INTEGER;
BEGIN
  DELETE FROM scraped_urls_history WHERE last_seen_at < NOW() - INTERVAL '7 days';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  INSERT INTO system_logs (level, message, context, function_name)
  VALUES ('info', 'Automated cleanup of old scraped URLs history',
    jsonb_build_object('deleted_count', deleted_count, 'retention_days', 7), 'cleanup_old_scraped_urls');
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.cleanup_old_system_logs() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_old_scraped_urls() FROM PUBLIC, anon, authenticated;