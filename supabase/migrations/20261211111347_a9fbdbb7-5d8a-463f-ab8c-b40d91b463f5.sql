CREATE TABLE public.feed_idea_usage (
  day date NOT NULL,
  visitor_key text NOT NULL,
  uses integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, visitor_key)
);
REVOKE ALL ON public.feed_idea_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.feed_idea_usage TO service_role;
ALTER TABLE public.feed_idea_usage ENABLE ROW LEVEL SECURITY;

-- Atomically claim one free idea. Returns 'ok', 'visitor_limit' or 'total_limit'.
CREATE OR REPLACE FUNCTION public.claim_feed_idea(p_visitor text, p_per_visitor int, p_total int)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d date := (now() AT TIME ZONE 'Europe/London')::date; v int; t int; fresh boolean;
BEGIN
  INSERT INTO feed_idea_usage(day, visitor_key, uses) VALUES (d, '__total__', 0)
    ON CONFLICT DO NOTHING RETURNING true INTO fresh;
  IF fresh THEN DELETE FROM feed_idea_usage WHERE day < d - 1; END IF;
  SELECT uses INTO t FROM feed_idea_usage WHERE day = d AND visitor_key = '__total__' FOR UPDATE;
  SELECT uses INTO v FROM feed_idea_usage WHERE day = d AND visitor_key = p_visitor FOR UPDATE;
  IF coalesce(v,0) >= p_per_visitor THEN RETURN 'visitor_limit'; END IF;
  IF t >= p_total THEN RETURN 'total_limit'; END IF;
  UPDATE feed_idea_usage SET uses = uses + 1 WHERE day = d AND visitor_key = '__total__';
  INSERT INTO feed_idea_usage(day, visitor_key, uses) VALUES (d, p_visitor, 1)
    ON CONFLICT (day, visitor_key) DO UPDATE SET uses = feed_idea_usage.uses + 1;
  RETURN 'ok';
END $$;

-- Give back a claim when the generation itself failed.
CREATE OR REPLACE FUNCTION public.release_feed_idea(p_visitor text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE feed_idea_usage SET uses = greatest(uses - 1, 0)
  WHERE day = (now() AT TIME ZONE 'Europe/London')::date AND visitor_key IN (p_visitor, '__total__');
$$;

REVOKE ALL ON FUNCTION public.claim_feed_idea(text,int,int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_feed_idea(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_feed_idea(text,int,int) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_feed_idea(text) TO service_role;