ALTER TABLE public.feed_slack
  ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN mode text NOT NULL DEFAULT 'auto' CHECK (mode IN ('auto','hand'));
ALTER TABLE public.feed_slack DROP CONSTRAINT feed_slack_pkey;
ALTER TABLE public.feed_slack ADD PRIMARY KEY (id);
CREATE INDEX feed_slack_topic_idx ON public.feed_slack (topic_id);
CREATE UNIQUE INDEX feed_slack_one_channel ON public.feed_slack (topic_id, COALESCE(team_name, ''), channel_id) WHERE channel_id IS NOT NULL;
CREATE UNIQUE INDEX feed_slack_one_address ON public.feed_slack (topic_id, webhook_url);

CREATE OR REPLACE FUNCTION public.feed_slack_limit() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF (SELECT count(*) FROM public.feed_slack WHERE topic_id = NEW.topic_id) >= 5 THEN
    RAISE EXCEPTION 'slack_channel_limit';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.feed_slack_limit() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER feed_slack_limit BEFORE INSERT ON public.feed_slack FOR EACH ROW EXECUTE FUNCTION public.feed_slack_limit();

ALTER TABLE public.feed_slack_sends
  ADD COLUMN slack_id uuid,
  ADD COLUMN channel text,
  ADD COLUMN route text NOT NULL DEFAULT 'auto' CHECK (route IN ('auto','hand'));
UPDATE public.feed_slack_sends s SET slack_id = fs.id, channel = fs.channel FROM public.feed_slack fs WHERE fs.topic_id = s.topic_id;
DROP INDEX public.feed_slack_sends_once;
CREATE UNIQUE INDEX feed_slack_sends_once ON public.feed_slack_sends (slack_id, topic_article_id) WHERE kind = 'story' AND slack_id IS NOT NULL;
CREATE INDEX feed_slack_sends_channel ON public.feed_slack_sends (slack_id, created_at DESC);

ALTER TABLE public.feed_slack_connects ADD COLUMN slack_id uuid;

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