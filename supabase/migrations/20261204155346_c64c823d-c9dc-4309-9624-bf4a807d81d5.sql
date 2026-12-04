CREATE OR REPLACE FUNCTION public.agency_feed_status(p_topic uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE f record; a record; v_reason text; v_alert record;
BEGIN
  IF NOT public.can_manage_topic(p_topic) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO f FROM agency_feeds WHERE topic_id = p_topic;
  IF NOT FOUND OR NOT public.agencies_enabled() THEN RETURN NULL; END IF;
  SELECT name, hold_message INTO a FROM agencies WHERE id = f.agency_id;
  v_reason := public.agency_feed_pause_reason(p_topic);
  SELECT level, message INTO v_alert FROM agency_alerts WHERE topic_id = p_topic AND level = '80' ORDER BY created_at DESC LIMIT 1;
  RETURN jsonb_build_object('agency', a.name, 'pause', v_reason, 'hold_message', a.hold_message,
    'credits', f.allowance_balance + f.allocation_balance,
    'low', v_reason IS NULL AND v_alert.level IS NOT NULL AND (SELECT max(created_at) FROM agency_alerts WHERE topic_id = p_topic AND level = '80') > coalesce((SELECT max(created_at) FROM agency_ledger WHERE topic_id = p_topic AND kind IN ('allocate','move_in','allowance')), 'epoch'));
END $$;
REVOKE EXECUTE ON FUNCTION public.agency_feed_status(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.agency_feed_status(uuid) TO authenticated, service_role;