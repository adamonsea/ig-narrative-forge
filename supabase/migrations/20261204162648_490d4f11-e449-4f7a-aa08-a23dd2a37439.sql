CREATE POLICY "Superadmin reads all source health"
ON public.source_health_checks FOR SELECT TO authenticated
USING (public.has_role((select auth.uid()), 'superadmin'));

CREATE POLICY "Superadmin can view feed leads"
ON public.feed_leads FOR SELECT TO authenticated
USING (public.has_role((select auth.uid()), 'superadmin'));