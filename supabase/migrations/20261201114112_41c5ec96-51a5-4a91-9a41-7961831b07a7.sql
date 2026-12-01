DROP POLICY "Reader visible featured groups" ON public.topic_event_clusters;
CREATE POLICY "Public featured groups" ON public.topic_event_clusters FOR SELECT TO anon,authenticated USING (status='active' AND EXISTS (SELECT 1 FROM public.topics t WHERE t.id=topic_id AND t.is_public AND t.is_active AND NOT coalesce(t.is_archived,false)));
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.get_public_event_themes(uuid)'::regprocedure) INTO d;
 d:=replace(d,'((t.is_public AND t.is_active) OR public.can_manage_topic(t.id))','(t.is_public AND t.is_active)');
 EXECUTE d;
END $$;