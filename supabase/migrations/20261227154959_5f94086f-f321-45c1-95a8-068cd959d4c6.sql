CREATE OR REPLACE FUNCTION public.queue_story_for_slack()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_topic uuid; v_n int;
BEGIN
  IF NEW.is_published IS TRUE AND NEW.status = 'published' AND NEW.topic_article_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NOT (OLD.is_published IS TRUE AND OLD.status = 'published')) THEN
    BEGIN
      SELECT ta.topic_id INTO v_topic
        FROM public.topic_articles ta
        JOIN public.feed_slack fs ON fs.topic_id = ta.topic_id AND fs.enabled
       WHERE ta.id = NEW.topic_article_id;
      IF v_topic IS NOT NULL THEN
        INSERT INTO public.feed_slack_sends (topic_id, topic_article_id, story_id, kind, headline, status)
        VALUES (v_topic, NEW.topic_article_id, NEW.id, 'story', NEW.title, 'queued')
        ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n > 0 THEN
          PERFORM net.http_post(
            url := 'https://curatr.pro/api/public/slack-send',
            headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret',
              (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'search_sync_secret')),
            body := '{}'::jsonb, timeout_milliseconds := 60000);
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.queue_story_for_slack() FROM PUBLIC, anon, authenticated;