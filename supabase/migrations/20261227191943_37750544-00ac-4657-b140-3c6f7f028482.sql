CREATE OR REPLACE FUNCTION public.mcp_studio_write(p_tool text, p_client_id text, p_topic_id uuid DEFAULT NULL::uuid, p_credits integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid := (select auth.uid()); s jsonb; n int; v int;
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Sign in to Curatr first.' USING ERRCODE='42501'; END IF;
 IF p_topic_id IS NOT NULL AND (NOT can_manage_topic(p_topic_id) OR NOT EXISTS(SELECT 1 FROM topics WHERE id=p_topic_id AND created_by=u AND NOT coalesce(is_archived,false))) THEN RAISE EXCEPTION 'That feed is not one you own.' USING ERRCODE='42501'; END IF;
 IF p_tool NOT IN ('draft_feed','update_sources','set_branding','pin_stories','get_preview','update_coverage','remove_stories','set_autopilot','archive_feed') THEN RAISE EXCEPTION 'Unknown tool'; END IF;
 -- Phase 3 tools always act on one named feed.
 IF p_tool IN ('update_coverage','remove_stories','set_autopilot','archive_feed') AND p_topic_id IS NULL THEN RAISE EXCEPTION 'That feed is not one you own.' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('studio:'||u::text,0));
 SELECT version INTO v FROM mcp_studio_grants WHERE user_id=u AND client_id=p_client_id;
 IF coalesce(v,0)<2 THEN RAISE EXCEPTION 'To allow changes, disconnect Curatr and connect it again.' USING ERRCODE='42501'; END IF;
 s := billing_owner_status(u);
 IF p_tool <> 'get_preview' THEN
 SELECT count(*) INTO n FROM usage_events WHERE payer_id=u AND actor='mcp_studio' AND kind='studio_write' AND created_at>now()-interval '1 hour';
 IF n>=30 THEN RAISE EXCEPTION 'Too many changes. Try again in an hour.'; END IF;
 END IF;
 IF p_tool='draft_feed' THEN
 SELECT count(*) INTO n FROM usage_events WHERE payer_id=u AND actor='mcp_studio' AND kind='studio_write' AND ref_id='draft_feed' AND created_at>=date_trunc('day',now());
 IF n>=5 THEN RAISE EXCEPTION 'You have made five draft feeds today. Try again tomorrow.'; END IF;
 IF coalesce((s->>'enforce')::boolean,false) AND NOT coalesce((s->>'is_pro')::boolean,false) AND NOT coalesce((s->>'exempt')::boolean,false) AND EXISTS(SELECT 1 FROM topics WHERE created_by=u) THEN RAISE EXCEPTION 'Free accounts have one feed. Upgrade: https://curatr.pro/pricing'; END IF;
 END IF;
 IF p_credits>0 AND NOT coalesce((s->>'exempt')::boolean,false) THEN
 IF coalesce((s->>'balance')::int,0)<p_credits THEN RAISE EXCEPTION 'Out of credits. Top up: https://curatr.pro/usage'; END IF;
 IF coalesce((s->>'today_credits')::int,0)+p_credits>coalesce((s->>'daily_cap')::int,0) THEN RAISE EXCEPTION 'You have reached today''s credit limit. Try again tomorrow.'; END IF;
 END IF;
 INSERT INTO usage_events(payer_id,topic_id,actor,kind,credits,stories,shadow,outcome,ref_id) VALUES(u,p_topic_id,'mcp_studio',CASE WHEN p_tool='get_preview' THEN 'studio_preview' ELSE 'studio_write' END,0,0,true,'allowed',p_tool);
 RETURN s;
END $function$;

CREATE OR REPLACE FUNCTION public.mcp_studio_usage(p_topic_id uuid, p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid := (select auth.uid()); d int := least(greatest(coalesce(p_days,7),1),31); r jsonb;
BEGIN
 IF u IS NULL OR NOT can_manage_topic(p_topic_id) OR NOT EXISTS(SELECT 1 FROM topics WHERE id=p_topic_id AND created_by=u) THEN
  RAISE EXCEPTION 'That feed is not one you own.' USING ERRCODE='42501';
 END IF;
 SELECT jsonb_build_object(
   'days', d,
   'stories_written', coalesce(sum(stories) FILTER (WHERE kind='rewrite'),0),
   'pictures_made', count(*) FILTER (WHERE kind='picture'),
   'picture_credits', coalesce(sum(credits) FILTER (WHERE kind='picture'),0),
   'credits_used', coalesce(sum(credits),0),
   'billing_exempt', coalesce((billing_owner_status(u)->>'exempt')::boolean,false))
  INTO r FROM usage_events
  WHERE topic_id=p_topic_id AND actor<>'mcp_studio' AND created_at >= now() - make_interval(days => d);
 RETURN r;
END $function$;

REVOKE ALL ON FUNCTION public.mcp_studio_usage(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mcp_studio_usage(uuid, integer) TO authenticated, service_role;