
CREATE OR REPLACE FUNCTION public.is_agency_feed_member(p_topic uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL AND public.agencies_enabled() AND EXISTS (
    SELECT 1 FROM public.agency_feeds f JOIN public.agency_members m ON m.agency_id = f.agency_id
    WHERE f.topic_id = p_topic AND m.user_id = (SELECT auth.uid()))
$$;
REVOKE EXECUTE ON FUNCTION public.is_agency_feed_member(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_agency_feed_member(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_view_topic_stats(p_topic_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (select auth.uid()) IS NOT NULL AND (
    EXISTS (SELECT 1 FROM topics t WHERE t.id = p_topic_id AND t.created_by = (select auth.uid()))
    OR has_role((select auth.uid()), 'admin') OR has_role((select auth.uid()), 'superadmin')
    OR public.is_agency_feed_member(p_topic_id))
$function$;

-- Mirror every owner policy on feed-scoped tables (same command) for agency staff.
DO $$
DECLARE p record; n int := 0;
BEGIN
  FOR p IN
    SELECT DISTINCT pp.tablename, pp.cmd FROM pg_policies pp
    WHERE pp.schemaname = 'public' AND coalesce(pp.qual,'') || coalesce(pp.with_check,'') LIKE '%created_by%'
      AND pp.tablename NOT LIKE 'agency%' AND pp.tablename NOT IN ('topics','topic_memberships')
      AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = pp.tablename AND c.column_name = 'topic_id')
  LOOP
    n := n + 1;
    IF p.cmd = 'SELECT' OR p.cmd = 'DELETE' THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR %s TO authenticated USING (public.is_agency_feed_member(topic_id))', 'agency_staff_' || lower(p.cmd), p.tablename, p.cmd);
    ELSIF p.cmd = 'INSERT' THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_agency_feed_member(topic_id))', 'agency_staff_insert', p.tablename);
    ELSE
      EXECUTE format('CREATE POLICY %I ON public.%I FOR %s TO authenticated USING (public.is_agency_feed_member(topic_id)) WITH CHECK (public.is_agency_feed_member(topic_id))', 'agency_staff_' || lower(p.cmd), p.tablename, p.cmd);
    END IF;
  END LOOP;
  RAISE NOTICE 'agency mirror policies: %', n;
END $$;

CREATE POLICY agency_staff_select ON public.topics FOR SELECT TO authenticated USING (public.is_agency_feed_member(id));
CREATE POLICY agency_staff_update ON public.topics FOR UPDATE TO authenticated USING (public.is_agency_feed_member(id)) WITH CHECK (public.is_agency_feed_member(id));
CREATE POLICY agency_staff_all ON public.stories FOR ALL TO authenticated
  USING (topic_article_id IS NOT NULL AND public.is_agency_feed_member((SELECT ta.topic_id FROM public.topic_articles ta WHERE ta.id = stories.topic_article_id)))
  WITH CHECK (topic_article_id IS NOT NULL AND public.is_agency_feed_member((SELECT ta.topic_id FROM public.topic_articles ta WHERE ta.id = stories.topic_article_id)));
CREATE POLICY agency_staff_all ON public.slides FOR ALL TO authenticated
  USING (public.is_agency_feed_member((SELECT ta.topic_id FROM public.stories s JOIN public.topic_articles ta ON ta.id = s.topic_article_id WHERE s.id = slides.story_id)))
  WITH CHECK (public.is_agency_feed_member((SELECT ta.topic_id FROM public.stories s JOIN public.topic_articles ta ON ta.id = s.topic_article_id WHERE s.id = slides.story_id)));
CREATE POLICY agency_staff_all ON public.visuals FOR ALL TO authenticated
  USING (public.is_agency_feed_member((SELECT ta.topic_id FROM public.slides sl JOIN public.stories s ON s.id = sl.story_id JOIN public.topic_articles ta ON ta.id = s.topic_article_id WHERE sl.id = visuals.slide_id)))
  WITH CHECK (public.is_agency_feed_member((SELECT ta.topic_id FROM public.slides sl JOIN public.stories s ON s.id = sl.story_id JOIN public.topic_articles ta ON ta.id = s.topic_article_id WHERE sl.id = visuals.slide_id)));
CREATE POLICY agency_staff_select ON public.shared_article_content FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.topic_articles ta WHERE ta.shared_content_id = shared_article_content.id AND public.is_agency_feed_member(ta.topic_id)));

-- Agency feeds appear on agency staff's dashboard cards.
DO $$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.get_dashboard_feed_cards(uuid)'::regprocedure);
  IF position('WHERE tp.created_by = p_user_id AND tp.is_archived = false' in d) = 0 THEN RAISE EXCEPTION 'dashboard function changed shape'; END IF;
  d := replace(d, 'WHERE tp.created_by = p_user_id AND tp.is_archived = false',
    'WHERE (tp.created_by = p_user_id OR tp.id IN (SELECT af.topic_id FROM agency_feeds af JOIN agency_members am ON am.agency_id = af.agency_id WHERE am.user_id = p_user_id AND public.agencies_enabled())) AND tp.is_archived = false');
  EXECUTE d;
END $$;
