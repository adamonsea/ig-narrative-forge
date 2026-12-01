GRANT SELECT ON public.topic_event_clusters TO anon,authenticated;
CREATE POLICY "Reader visible featured groups" ON public.topic_event_clusters FOR SELECT TO anon,authenticated USING (
 status='active' AND EXISTS (SELECT 1 FROM public.topics t WHERE t.id=topic_id AND NOT coalesce(t.is_archived,false) AND ((t.is_public AND t.is_active) OR public.can_manage_topic(t.id)))
);
ALTER FUNCTION public.get_public_event_themes(uuid) SECURITY INVOKER;
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.get_public_event_themes(uuid)'::regprocedure) INTO d;
 d:=replace(d,'IF NOT coalesce(public.reader_can_access_feed(p_topic_id), false) THEN RETURN ''[]''::jsonb; END IF;',
 'IF NOT EXISTS (SELECT 1 FROM public.topics t WHERE t.id=p_topic_id AND NOT coalesce(t.is_archived,false) AND ((t.is_public AND t.is_active) OR public.can_manage_topic(t.id))) THEN RETURN ''[]''::jsonb; END IF;');
 EXECUTE d;
END $$;