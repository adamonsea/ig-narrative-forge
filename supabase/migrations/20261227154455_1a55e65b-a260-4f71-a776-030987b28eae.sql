CREATE TABLE public.feed_slack (
  topic_id uuid PRIMARY KEY REFERENCES public.topics(id) ON DELETE CASCADE,
  webhook_url text NOT NULL CHECK (webhook_url ~ '^https://hooks\.slack\.com/services/'),
  enabled boolean NOT NULL DEFAULT true,
  enabled_at timestamptz,
  off_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.feed_slack FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.feed_slack TO service_role;
ALTER TABLE public.feed_slack ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Server only" ON public.feed_slack FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE public.feed_slack_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  topic_article_id uuid,
  story_id uuid,
  kind text NOT NULL DEFAULT 'story' CHECK (kind IN ('story','test')),
  headline text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','skipped')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE UNIQUE INDEX feed_slack_sends_once ON public.feed_slack_sends (topic_id, topic_article_id) WHERE kind = 'story';
CREATE INDEX feed_slack_sends_recent ON public.feed_slack_sends (topic_id, created_at DESC);
CREATE INDEX feed_slack_sends_queued ON public.feed_slack_sends (created_at) WHERE status = 'queued';
REVOKE ALL ON public.feed_slack_sends FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.feed_slack_sends TO service_role;
ALTER TABLE public.feed_slack_sends ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Server only" ON public.feed_slack_sends FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TRIGGER update_feed_slack_updated_at BEFORE UPDATE ON public.feed_slack
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Queue a story for Slack the first time it becomes published. Never blocks publishing.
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
            url := 'https://fpoywkjgdapgjtdeooak.supabase.co/functions/v1/slack-send',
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

CREATE TRIGGER stories_queue_for_slack AFTER INSERT OR UPDATE OF is_published, status ON public.stories
  FOR EACH ROW EXECUTE FUNCTION public.queue_story_for_slack();