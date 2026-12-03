DROP POLICY IF EXISTS "Content sources viewable by topic owners" ON public.content_sources;
DROP POLICY IF EXISTS "Topic creators can view their sources" ON public.content_sources;
DROP POLICY IF EXISTS content_sources_user_update ON public.content_sources;

-- A source that belongs to a feed is visible/editable only by that feed's owner (or admin).
-- The region path applies only to unassigned (regional) sources, so two owners in one town never see each other's.
CREATE POLICY "Topic creators can view their sources" ON public.content_sources
FOR SELECT TO authenticated
USING (
  (topic_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.topics t WHERE t.id = content_sources.topic_id AND t.created_by = (SELECT auth.uid())))
  OR (topic_id IS NULL AND region IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_regions ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.region = content_sources.region))
  OR public.has_role((SELECT auth.uid()), 'admin'::app_role)
);

CREATE POLICY content_sources_user_update ON public.content_sources
FOR UPDATE TO authenticated
USING (
  (topic_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.topics t WHERE t.id = content_sources.topic_id AND t.created_by = (SELECT auth.uid())))
  OR (topic_id IS NULL AND region IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_regions ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.region = content_sources.region))
  OR public.has_role((SELECT auth.uid()), 'admin'::app_role)
)
WITH CHECK (
  (topic_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.topics t WHERE t.id = content_sources.topic_id AND t.created_by = (SELECT auth.uid())))
  OR (topic_id IS NULL AND region IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_regions ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.region = content_sources.region))
  OR public.has_role((SELECT auth.uid()), 'admin'::app_role)
);