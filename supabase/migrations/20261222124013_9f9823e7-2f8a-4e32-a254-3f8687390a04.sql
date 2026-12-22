CREATE OR REPLACE FUNCTION public.admin_social_trials() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = (select auth.uid()) AND role IN ('admin','superadmin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'owner',coalesce(u.email,''),'enabled',t.social_sources_enabled) ORDER BY t.name) FROM public.topics t LEFT JOIN auth.users u ON u.id=t.created_by WHERE coalesce(t.is_archived,false)=false),'[]'::jsonb);
END; $$;
REVOKE ALL ON FUNCTION public.admin_social_trials() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_social_trials() TO authenticated;
CREATE OR REPLACE FUNCTION public.admin_set_social_trial(p_topic_id uuid,p_enabled boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=(select auth.uid()) AND role='superadmin') THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
 IF p_topic_id IS NULL OR p_enabled IS NULL THEN RAISE EXCEPTION 'Feed and choice required' USING ERRCODE='22023'; END IF;
 UPDATE public.topics SET social_sources_enabled=p_enabled WHERE id=p_topic_id AND coalesce(is_archived,false)=false;
 IF NOT FOUND THEN RAISE EXCEPTION 'Feed not found' USING ERRCODE='P0002'; END IF;
 RETURN p_enabled;
END; $$;
REVOKE ALL ON FUNCTION public.admin_set_social_trial(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_social_trial(uuid,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.guard_social_trial() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF (TG_OP='INSERT' AND NEW.social_sources_enabled=true) OR (TG_OP='UPDATE' AND NEW.social_sources_enabled IS DISTINCT FROM OLD.social_sources_enabled) THEN
  IF coalesce((select auth.role()),'') <> 'service_role' AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=(select auth.uid()) AND role='superadmin') THEN RAISE EXCEPTION 'Trial access is admin-controlled' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_social_trial() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_social_trial BEFORE INSERT OR UPDATE OF social_sources_enabled ON public.topics FOR EACH ROW EXECUTE FUNCTION public.guard_social_trial();