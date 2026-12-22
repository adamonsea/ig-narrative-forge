CREATE OR REPLACE FUNCTION public.admin_social_trials() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF coalesce((select auth.role()),'') <> 'service_role' THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'owner',coalesce(u.email,''),'enabled',t.social_sources_enabled) ORDER BY t.name) FROM public.topics t LEFT JOIN auth.users u ON u.id=t.created_by WHERE coalesce(t.is_archived,false)=false),'[]'::jsonb);
END; $$;
CREATE OR REPLACE FUNCTION public.admin_set_social_trial(p_topic_id uuid,p_enabled boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF coalesce((select auth.role()),'') <> 'service_role' THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 IF p_topic_id IS NULL OR p_enabled IS NULL THEN RAISE EXCEPTION 'Feed and choice required' USING ERRCODE='22023'; END IF;
 UPDATE public.topics SET social_sources_enabled=p_enabled WHERE id=p_topic_id AND coalesce(is_archived,false)=false;
 IF NOT FOUND THEN RAISE EXCEPTION 'Feed not found' USING ERRCODE='P0002'; END IF;
 RETURN p_enabled;
END; $$;
REVOKE ALL ON FUNCTION public.admin_social_trials(),public.admin_set_social_trial(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_social_trials(),public.admin_set_social_trial(uuid,boolean) TO service_role;