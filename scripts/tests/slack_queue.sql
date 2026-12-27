-- Slack queue: a story is queued once, the first time it is published on a feed with Slack on.
-- Runs on the private "zztest Own content" feed. Ends by raising, so everything rolls back and nothing is sent.
DO $test$
DECLARE feed uuid; sc uuid; ta uuid; ta2 uuid; st uuid; n int;
BEGIN
  SELECT id INTO feed FROM public.topics WHERE name = 'zztest Own content' LIMIT 1;
  IF feed IS NULL THEN RAISE EXCEPTION 'zztest Own content feed missing'; END IF;
  INSERT INTO public.shared_article_content(url, normalized_url, title, body, source_domain)
    VALUES ('https://zztest.example/slack-a', 'zztest-slack-a-' || gen_random_uuid(), 'zztest a', 'body', 'zztest.example') RETURNING id INTO sc;
  INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed, 'processed') RETURNING id INTO ta;
  INSERT INTO public.shared_article_content(url, normalized_url, title, body, source_domain)
    VALUES ('https://zztest.example/slack-b', 'zztest-slack-b-' || gen_random_uuid(), 'zztest b', 'body', 'zztest.example') RETURNING id INTO sc;
  INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed, 'processed') RETURNING id INTO ta2;

  -- 1: Slack not set up: publishing queues nothing.
  INSERT INTO public.stories(title, topic_article_id, status, is_published) VALUES ('zztest slack off', ta2, 'published', true);
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE topic_id = feed;
  IF n <> 0 THEN RAISE EXCEPTION '1 failed: queued with Slack off (%)', n; END IF;

  INSERT INTO public.feed_slack(topic_id, webhook_url, enabled, enabled_at) VALUES (feed, 'https://hooks.slack.com/services/ZZTEST/ZZTEST/zztest', true, now());

  -- 2: a draft queues nothing; publishing it queues once.
  INSERT INTO public.stories(title, topic_article_id, status, is_published) VALUES ('zztest slack', ta, 'draft', false) RETURNING id INTO st;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE topic_id = feed;
  IF n <> 0 THEN RAISE EXCEPTION '2 failed: draft queued'; END IF;
  UPDATE public.stories SET status = 'published', is_published = true WHERE id = st;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE topic_id = feed AND story_id = st AND status = 'queued';
  IF n <> 1 THEN RAISE EXCEPTION '2 failed: publish queued % rows', n; END IF;

  -- 3: an edit, and unpublish then publish again, queue nothing more.
  UPDATE public.stories SET title = 'zztest slack edited' WHERE id = st;
  UPDATE public.stories SET status = 'draft', is_published = false WHERE id = st;
  UPDATE public.stories SET status = 'published', is_published = true WHERE id = st;
  -- 4: returned to review and written again as a new story: still once.
  DELETE FROM public.stories WHERE id = st;
  INSERT INTO public.stories(title, topic_article_id, status, is_published) VALUES ('zztest slack again', ta, 'published', true);
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE topic_id = feed;
  IF n <> 1 THEN RAISE EXCEPTION '3-4 failed: % rows after republish', n; END IF;

  -- 5: switched off: a new story queues nothing.
  UPDATE public.feed_slack SET enabled = false WHERE topic_id = feed;
  UPDATE public.stories SET status = 'draft', is_published = false WHERE topic_article_id = ta2;
  UPDATE public.stories SET status = 'published', is_published = true WHERE topic_article_id = ta2;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE topic_id = feed;
  IF n <> 1 THEN RAISE EXCEPTION '5 failed: queued while off'; END IF;

  RAISE EXCEPTION 'ROLLBACK: slack_queue 5/5 passed';
END $test$;
