-- Arrivals are written only by record_link_arrival and read only through guarded functions.
REVOKE ALL ON public.feed_link_arrivals FROM authenticated, anon;