-- One active row per feed, type and device. Extras are switched off, never deleted.
UPDATE public.topic_newsletter_signups s
SET is_active = false, updated_at = now()
WHERE s.is_active AND s.push_subscription IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.topic_newsletter_signups o
    WHERE o.is_active AND o.push_subscription IS NOT NULL
      AND o.topic_id = s.topic_id
      AND o.notification_type IS NOT DISTINCT FROM s.notification_type
      AND o.push_subscription->>'endpoint' = s.push_subscription->>'endpoint'
      AND (o.created_at, o.id) > (s.created_at, s.id)
  );

CREATE UNIQUE INDEX IF NOT EXISTS topic_newsletter_signups_one_device
  ON public.topic_newsletter_signups (topic_id, notification_type, (push_subscription->>'endpoint'))
  WHERE is_active AND push_subscription IS NOT NULL;

-- Once-only record of roundup notifications: claimed before sending.
CREATE TABLE public.push_sends (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  notification_type text NOT NULL CHECK (notification_type IN ('daily','weekly')),
  roundup_id uuid NOT NULL,
  devices integer NOT NULL DEFAULT 0,
  delivered integer NOT NULL DEFAULT 0,
  gone integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  statuses jsonb NOT NULL DEFAULT '{}'::jsonb,
  stopped boolean NOT NULL DEFAULT false,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (topic_id, notification_type, roundup_id)
);
REVOKE ALL ON public.push_sends FROM anon, authenticated;
GRANT ALL ON public.push_sends TO service_role;
ALTER TABLE public.push_sends ENABLE ROW LEVEL SECURITY;
CREATE INDEX push_sends_finished_idx ON public.push_sends (finished_at);