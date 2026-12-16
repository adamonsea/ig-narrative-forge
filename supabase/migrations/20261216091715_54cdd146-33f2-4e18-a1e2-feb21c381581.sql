-- Tracked links are read only through guarded functions (as arrivals are), so no app role reads the table directly.
DROP POLICY IF EXISTS "Feed managers can see their feed's links" ON public.feed_links;
REVOKE ALL ON public.feed_links FROM authenticated, anon;