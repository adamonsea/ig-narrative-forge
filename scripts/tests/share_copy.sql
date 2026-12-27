-- JPG copy of a story picture: replacing or removing the picture never leaves an old copy behind.
-- Runs on the private "zztest Own content" feed. Ends by raising, so everything rolls back.
DO $test$
DECLARE feed uuid; sc uuid; ta uuid; st uuid; r record;
BEGIN
  SELECT id INTO feed FROM public.topics WHERE name = 'zztest Own content' LIMIT 1;
  IF feed IS NULL THEN RAISE EXCEPTION 'zztest Own content feed missing'; END IF;
  INSERT INTO public.shared_article_content(url, normalized_url, title, body, source_domain)
    VALUES ('https://zztest.example/share-a', 'zztest-share-a-' || gen_random_uuid(), 'zztest a', 'body', 'zztest.example') RETURNING id INTO sc;
  INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed, 'processed') RETURNING id INTO ta;
  INSERT INTO public.stories(title, topic_article_id, status, is_published) VALUES ('zztest share', ta, 'draft', false) RETURNING id INTO st;

  -- 1: picture and copy saved in the same write: both kept.
  UPDATE public.stories SET cover_illustration_url = 'https://x/a.webp', cover_share_url = 'https://x/a.jpg', cover_share_width = 1200, cover_share_height = 800, cover_share_bytes = 100 WHERE id = st;
  SELECT cover_share_url, cover_share_width INTO r FROM public.stories WHERE id = st;
  IF r.cover_share_url IS DISTINCT FROM 'https://x/a.jpg' OR r.cover_share_width <> 1200 THEN RAISE EXCEPTION '1 failed: copy not kept'; END IF;

  -- 2: an unrelated edit keeps the copy.
  UPDATE public.stories SET title = 'zztest share 2', cover_illustration_url = 'https://x/a.webp' WHERE id = st;
  SELECT cover_share_url INTO r FROM public.stories WHERE id = st;
  IF r.cover_share_url IS NULL THEN RAISE EXCEPTION '2 failed: copy lost on an unrelated edit'; END IF;

  -- 3: picture replaced with a new copy: the new copy is recorded.
  UPDATE public.stories SET cover_illustration_url = 'https://x/b.webp', cover_share_url = 'https://x/b.jpg', cover_share_width = 900, cover_share_height = 600, cover_share_bytes = 90 WHERE id = st;
  SELECT cover_share_url, cover_share_width INTO r FROM public.stories WHERE id = st;
  IF r.cover_share_url IS DISTINCT FROM 'https://x/b.jpg' OR r.cover_share_width <> 900 THEN RAISE EXCEPTION '3 failed: new copy not recorded'; END IF;

  -- 4: picture replaced by a route that supplies no copy: the old copy is cleared, size and all.
  UPDATE public.stories SET cover_illustration_url = 'https://x/c.webp' WHERE id = st;
  SELECT cover_share_url, cover_share_width, cover_share_height, cover_share_bytes INTO r FROM public.stories WHERE id = st;
  IF r.cover_share_url IS NOT NULL OR r.cover_share_width IS NOT NULL OR r.cover_share_height IS NOT NULL OR r.cover_share_bytes IS NOT NULL THEN RAISE EXCEPTION '4 failed: old copy still recorded'; END IF;

  -- 5: picture removed: the copy is cleared.
  UPDATE public.stories SET cover_share_url = 'https://x/c.jpg', cover_share_width = 1, cover_share_height = 1, cover_share_bytes = 1 WHERE id = st;
  UPDATE public.stories SET cover_illustration_url = NULL WHERE id = st;
  SELECT cover_share_url INTO r FROM public.stories WHERE id = st;
  IF r.cover_share_url IS NOT NULL THEN RAISE EXCEPTION '5 failed: copy kept after the picture was removed'; END IF;

  RAISE EXCEPTION 'ROLLBACK: share_copy 5/5 passed';
END $test$;
