-- lovable-cron-fallback-reviewed: bounded queue; the minute check is armed only when a send is held for its picture (hold_slack_send) and unschedules itself once nothing is queued; the 3-minute limit needs a timer and no function may be held open.
ALTER TABLE public.feed_slack_sends DROP CONSTRAINT feed_slack_sends_kind_check;
ALTER TABLE public.feed_slack_sends ADD CONSTRAINT feed_slack_sends_kind_check CHECK (kind = ANY (ARRAY['story'::text, 'test'::text, 'skip'::text]));

-- Wakes the Slack sender when a story send is waiting; with nothing waiting, stops the minute check.
CREATE OR REPLACE FUNCTION public.kick_slack_queue()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('slack-held-sends'));
  IF EXISTS (SELECT 1 FROM public.feed_slack_sends WHERE status = 'queued' AND kind = 'story') THEN
    PERFORM net.http_post(
      url := 'https://curatr.pro/api/public/slack-send',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret',
        (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'search_sync_secret')),
      body := '{}'::jsonb, timeout_milliseconds := 60000);
  ELSIF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'slack-held-sends') THEN
    PERFORM cron.unschedule('slack-held-sends');
  END IF;
END $function$;
REVOKE ALL ON FUNCTION public.kick_slack_queue() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kick_slack_queue() TO service_role;

-- A send goes back to waiting for its story's picture, and the minute check is armed until the queue is empty.
CREATE OR REPLACE FUNCTION public.hold_slack_send(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('slack-held-sends'));
  UPDATE public.feed_slack_sends SET status = 'queued', detail = 'Waiting for the picture'
   WHERE id = p_id AND status = 'sending' AND kind = 'story' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'slack-held-sends') THEN
    PERFORM cron.schedule('slack-held-sends', '* * * * *', 'SELECT public.kick_slack_queue()');
  END IF;
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.hold_slack_send(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_slack_send(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.queue_story_for_slack()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_n int;
BEGIN
  IF NEW.is_published IS TRUE AND NEW.status = 'published' AND NEW.topic_article_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NOT (OLD.is_published IS TRUE AND OLD.status = 'published')) THEN
    BEGIN
      -- A channel this source item has already gone to gets nothing more; its History says so.
      INSERT INTO public.feed_slack_sends (topic_id, slack_id, channel, route, topic_article_id, story_id, kind, headline, status, detail, finished_at)
      SELECT fs.topic_id, fs.id, fs.channel, 'auto', NEW.topic_article_id, NEW.id, 'skip', NEW.title, 'skipped', 'Already sent', now()
        FROM public.topic_articles ta
        JOIN public.feed_slack fs ON fs.topic_id = ta.topic_id AND fs.enabled AND fs.mode = 'auto'
       WHERE ta.id = NEW.topic_article_id
         AND EXISTS (SELECT 1 FROM public.feed_slack_sends d
                      WHERE d.slack_id = fs.id AND d.topic_article_id = NEW.topic_article_id AND d.kind = 'story' AND d.status = 'sent');
      -- Once per channel and source item: every switched-on channel in "Every new story" mode.
      INSERT INTO public.feed_slack_sends (topic_id, slack_id, channel, route, topic_article_id, story_id, kind, headline, status)
      SELECT fs.topic_id, fs.id, fs.channel, 'auto', NEW.topic_article_id, NEW.id, 'story', NEW.title, 'queued'
        FROM public.topic_articles ta
        JOIN public.feed_slack fs ON fs.topic_id = ta.topic_id AND fs.enabled AND fs.mode = 'auto'
       WHERE ta.id = NEW.topic_article_id
      ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n > 0 THEN
        PERFORM net.http_post(
          url := 'https://curatr.pro/api/public/slack-send',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret',
            (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'search_sync_secret')),
          body := '{}'::jsonb, timeout_milliseconds := 60000);
      END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
  RETURN NEW;
END $function$;

-- A story's picture has just been saved: send anything that was waiting for it.
CREATE OR REPLACE FUNCTION public.slack_picture_ready()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  BEGIN
    IF EXISTS (SELECT 1 FROM public.feed_slack_sends WHERE status = 'queued' AND kind = 'story' AND story_id = NEW.id) THEN
      PERFORM net.http_post(
        url := 'https://curatr.pro/api/public/slack-send',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret',
          (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'search_sync_secret')),
        body := '{}'::jsonb, timeout_milliseconds := 60000);
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.slack_picture_ready() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS slack_picture_ready ON public.stories;
CREATE TRIGGER slack_picture_ready AFTER UPDATE OF cover_illustration_url ON public.stories
  FOR EACH ROW WHEN (NEW.cover_illustration_url IS NOT NULL AND NEW.cover_illustration_url IS DISTINCT FROM OLD.cover_illustration_url)
  EXECUTE FUNCTION public.slack_picture_ready();