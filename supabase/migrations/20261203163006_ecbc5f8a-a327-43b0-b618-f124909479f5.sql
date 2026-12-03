DROP POLICY IF EXISTS "Articles update by service role and authorized users" ON public.articles;
DROP POLICY IF EXISTS articles_update_optimized ON public.articles;
DROP POLICY IF EXISTS "Articles viewable by authenticated users with region access" ON public.articles;
DROP POLICY IF EXISTS "Posts viewable by region access" ON public.posts;
DROP POLICY IF EXISTS "Posts manageable by region access" ON public.posts;
DROP POLICY IF EXISTS "Visuals manageable by region access" ON public.visuals;

-- Feed-owned rows: only that feed's owner (or admin). Region access applies only to rows with no feed.
CREATE POLICY articles_update_optimized ON public.articles FOR UPDATE
USING (
  (SELECT auth.role()) = 'service_role' OR public.has_role((SELECT auth.uid()), 'admin'::app_role)
  OR (topic_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.topics t WHERE t.id = articles.topic_id AND t.created_by = (SELECT auth.uid())))
  OR (topic_id IS NULL AND region IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_regions ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.region = articles.region))
);
CREATE POLICY "Articles viewable by authenticated users with region access" ON public.articles FOR SELECT
USING (
  public.has_role((SELECT auth.uid()), 'admin'::app_role)
  OR (topic_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.topics t WHERE t.id = articles.topic_id AND t.created_by = (SELECT auth.uid())))
  OR (topic_id IS NULL AND region IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_regions ur WHERE ur.user_id = (SELECT auth.uid()) AND ur.region = articles.region))
);
CREATE POLICY "Posts viewable by region access" ON public.posts FOR SELECT
USING (
  (SELECT auth.role()) = 'service_role' OR public.has_role((SELECT auth.uid()), 'admin'::app_role)
  OR EXISTS (SELECT 1 FROM public.stories s JOIN public.articles a ON a.id = s.article_id JOIN public.topics t ON t.id = a.topic_id
             WHERE s.id = posts.story_id AND t.created_by = (SELECT auth.uid()))
  OR EXISTS (SELECT 1 FROM public.stories s JOIN public.articles a ON a.id = s.article_id JOIN public.user_regions ur ON ur.region = a.region
             WHERE s.id = posts.story_id AND a.topic_id IS NULL AND ur.user_id = (SELECT auth.uid()))
  OR ((SELECT auth.uid()) IS NOT NULL AND EXISTS (SELECT 1 FROM public.stories s JOIN public.articles a ON a.id = s.article_id
             WHERE s.id = posts.story_id AND a.region IS NULL AND a.topic_id IS NULL))
);
CREATE POLICY "Posts manageable by region access" ON public.posts FOR ALL
USING (
  (SELECT auth.role()) = 'service_role' OR public.has_role((SELECT auth.uid()), 'admin'::app_role)
  OR EXISTS (SELECT 1 FROM public.stories s JOIN public.articles a ON a.id = s.article_id JOIN public.topics t ON t.id = a.topic_id
             WHERE s.id = posts.story_id AND t.created_by = (SELECT auth.uid()))
  OR EXISTS (SELECT 1 FROM public.stories s JOIN public.articles a ON a.id = s.article_id JOIN public.user_regions ur ON ur.region = a.region
             WHERE s.id = posts.story_id AND a.topic_id IS NULL AND ur.user_id = (SELECT auth.uid()))
);
CREATE POLICY "Visuals manageable by region access" ON public.visuals FOR ALL
USING (
  (SELECT auth.role()) = 'service_role' OR public.has_role((SELECT auth.uid()), 'admin'::app_role)
  OR EXISTS (SELECT 1 FROM public.slides sl JOIN public.stories s ON s.id = sl.story_id JOIN public.articles a ON a.id = s.article_id
             JOIN public.topics t ON t.id = a.topic_id WHERE sl.id = visuals.slide_id AND t.created_by = (SELECT auth.uid()))
  OR EXISTS (SELECT 1 FROM public.slides sl JOIN public.stories s ON s.id = sl.story_id JOIN public.articles a ON a.id = s.article_id
             JOIN public.user_regions ur ON ur.region = a.region WHERE sl.id = visuals.slide_id AND a.topic_id IS NULL AND ur.user_id = (SELECT auth.uid()))
);