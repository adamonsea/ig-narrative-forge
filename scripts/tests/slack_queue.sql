-- Slack queue: a story is queued once per channel, the first time it is published, for every switched-on
-- channel in "Every new story" mode. Up to 5 channels per feed; no channel twice.
-- A republish to a channel that already has the source item leaves a "skipped, already sent" row; a send held
-- for its picture goes back to waiting once, and the minute check exists only while something waits.
-- Runs on the private "zztest Own content" feed. Ends by raising, so everything rolls back and nothing is sent.
DO $test$
DECLARE feed uuid; sc uuid; ta uuid; ta2 uuid; st uuid; n int; c1 uuid; c2 uuid; c3 uuid;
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

  INSERT INTO public.feed_slack(topic_id, webhook_url, enabled, enabled_at) VALUES (feed, 'https://hooks.slack.com/services/ZZTEST/ZZTEST/zztest', true, now()) RETURNING id INTO c1;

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

  -- 6: two channels on "Every new story" each get one row; "Only stories I send" gets none.
  UPDATE public.feed_slack SET enabled = true WHERE id = c1;
  INSERT INTO public.feed_slack(topic_id, webhook_url, enabled, enabled_at, channel, channel_id, team_name) VALUES (feed, 'https://hooks.slack.com/services/ZZTEST/ZZTEST/zztest2', true, now(), 'two', 'CZZ2', 'zz') RETURNING id INTO c2;
  INSERT INTO public.feed_slack(topic_id, webhook_url, enabled, enabled_at, mode, channel, channel_id, team_name) VALUES (feed, 'https://hooks.slack.com/services/ZZTEST/ZZTEST/zztest3', true, now(), 'hand', 'three', 'CZZ3', 'zz') RETURNING id INTO c3;
  INSERT INTO public.shared_article_content(url, normalized_url, title, body, source_domain)
    VALUES ('https://zztest.example/slack-c', 'zztest-slack-c-' || gen_random_uuid(), 'zztest c', 'body', 'zztest.example') RETURNING id INTO sc;
  INSERT INTO public.topic_articles(shared_content_id, topic_id, processing_status) VALUES (sc, feed, 'processed') RETURNING id INTO ta2;
  INSERT INTO public.stories(title, topic_article_id, status, is_published) VALUES ('zztest two channels', ta2, 'published', true) RETURNING id INTO st;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE story_id = st AND status = 'queued' AND route = 'auto' AND slack_id IN (c1, c2);
  IF n <> 2 THEN RAISE EXCEPTION '6 failed: % rows for two channels', n; END IF;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE slack_id = c3;
  IF n <> 0 THEN RAISE EXCEPTION '6 failed: hand-picked channel queued'; END IF;

  -- 7: changing the mode queues nothing; a hand-picked row takes the slot, so a republish adds nothing there.
  UPDATE public.feed_slack SET mode = 'auto' WHERE id = c3;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE slack_id = c3;
  IF n <> 0 THEN RAISE EXCEPTION '7 failed: mode change queued'; END IF;
  INSERT INTO public.feed_slack_sends(topic_id, slack_id, route, topic_article_id, story_id, kind, headline, status) VALUES (feed, c3, 'hand', ta2, st, 'story', 'zztest', 'sent');
  UPDATE public.stories SET status = 'draft', is_published = false WHERE id = st;
  UPDATE public.stories SET status = 'published', is_published = true WHERE id = st;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE topic_article_id = ta2 AND kind = 'story';
  IF n <> 3 THEN RAISE EXCEPTION '7 failed: % rows after republish', n; END IF;
  -- 10: that republish is recorded once in the channel's history as skipped, already sent; the waiting channels get no such row.
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE topic_article_id = ta2 AND kind = 'skip';
  IF n <> 1 THEN RAISE EXCEPTION '10 failed: % skip rows', n; END IF;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE slack_id = c3 AND story_id = st AND kind = 'skip' AND status = 'skipped' AND detail = 'Already sent';
  IF n <> 1 THEN RAISE EXCEPTION '10 failed: skip row not on the channel that had it'; END IF;
  BEGIN
    INSERT INTO public.feed_slack_sends(topic_id, slack_id, route, topic_article_id, story_id, kind, headline, status) VALUES (feed, c3, 'hand', ta2, st, 'story', 'zztest', 'sending');
    RAISE EXCEPTION '7 failed: same story taken twice for one channel';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  -- 8: the same channel twice is refused; so is a 6th channel.
  BEGIN
    INSERT INTO public.feed_slack(topic_id, webhook_url, channel_id, team_name) VALUES (feed, 'https://hooks.slack.com/services/ZZTEST/ZZTEST/zzdup', 'CZZ2', 'zz');
    RAISE EXCEPTION '8 failed: duplicate channel accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  INSERT INTO public.feed_slack(topic_id, webhook_url) VALUES (feed, 'https://hooks.slack.com/services/ZZTEST/ZZTEST/zz4'), (feed, 'https://hooks.slack.com/services/ZZTEST/ZZTEST/zz5');
  BEGIN
    INSERT INTO public.feed_slack(topic_id, webhook_url) VALUES (feed, 'https://hooks.slack.com/services/ZZTEST/ZZTEST/zz6');
    RAISE EXCEPTION '8 failed: 6th channel accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'slack_channel_limit' THEN RAISE; END IF; END;

  -- 9: removing one channel leaves the others and every record of what was sent.
  DELETE FROM public.feed_slack WHERE id = c2;
  SELECT count(*) INTO n FROM public.feed_slack WHERE topic_id = feed;
  IF n <> 4 THEN RAISE EXCEPTION '9 failed: % channels left', n; END IF;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE slack_id = c2;
  IF n <> 1 THEN RAISE EXCEPTION '9 failed: history lost'; END IF;

  -- 11: a send held for its picture goes back to waiting once, and only from a send in hand; the minute check
  -- exists while something waits and stops itself when nothing does.
  UPDATE public.feed_slack_sends SET status = 'sent' WHERE topic_id = feed AND status = 'queued' AND slack_id <> c1;
  SELECT id INTO sc FROM public.feed_slack_sends WHERE slack_id = c1 AND story_id = st AND kind = 'story';
  IF public.hold_slack_send(sc) THEN RAISE EXCEPTION '11 failed: held a send nobody had claimed'; END IF;
  UPDATE public.feed_slack_sends SET status = 'sending' WHERE topic_id = feed AND status = 'queued';
  IF NOT public.hold_slack_send(sc) THEN RAISE EXCEPTION '11 failed: not held'; END IF;
  SELECT count(*) INTO n FROM public.feed_slack_sends WHERE id = sc AND status = 'queued' AND detail = 'Waiting for the picture';
  IF n <> 1 THEN RAISE EXCEPTION '11 failed: held row not waiting'; END IF;
  SELECT count(*) INTO n FROM cron.job WHERE jobname = 'slack-held-sends';
  IF n <> 1 THEN RAISE EXCEPTION '11 failed: minute check not armed (%)', n; END IF;
  -- The picture is saved while it waits: the row is still there to be taken once, and the check stays armed.
  UPDATE public.stories SET cover_illustration_url = 'https://zztest.example/p.webp' WHERE id = st;
  PERFORM public.kick_slack_queue();
  SELECT count(*) INTO n FROM cron.job WHERE jobname = 'slack-held-sends';
  IF n <> 1 THEN RAISE EXCEPTION '11 failed: check stopped with a send waiting'; END IF;
  UPDATE public.feed_slack_sends SET status = 'sending' WHERE id = sc AND status = 'queued';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION '11 failed: held row not claimable'; END IF;
  UPDATE public.feed_slack_sends SET status = 'sending' WHERE id = sc AND status = 'queued';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION '11 failed: held row claimed twice'; END IF;
  UPDATE public.feed_slack_sends SET status = 'sent' WHERE topic_id = feed AND status IN ('queued', 'sending');
  IF EXISTS (SELECT 1 FROM public.feed_slack_sends WHERE status = 'queued' AND kind = 'story') THEN
    RAISE NOTICE 'other feeds have sends waiting; stop check not exercised';
  ELSE
    PERFORM public.kick_slack_queue();
    SELECT count(*) INTO n FROM cron.job WHERE jobname = 'slack-held-sends';
    IF n <> 0 THEN RAISE EXCEPTION '11 failed: minute check left running with nothing waiting'; END IF;
  END IF;

  RAISE EXCEPTION 'ROLLBACK: slack_queue 11/11 passed';
END $test$;
