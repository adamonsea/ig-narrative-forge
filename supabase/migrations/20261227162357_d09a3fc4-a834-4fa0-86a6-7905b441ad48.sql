ALTER TABLE public.feed_slack
  ADD COLUMN IF NOT EXISTS channel text,
  ADD COLUMN IF NOT EXISTS channel_id text,
  ADD COLUMN IF NOT EXISTS team_name text,
  ADD COLUMN IF NOT EXISTS connected_by uuid,
  ADD COLUMN IF NOT EXISTS connected_by_name text,
  ADD COLUMN IF NOT EXISTS connected_via text,
  ADD COLUMN IF NOT EXISTS connected_at timestamptz;

-- One-time values for connecting a feed to Slack: 'state' (10 minutes, one Add to Slack round trip)
-- and 'link' (7 days, a connect link a manager sends to someone with Slack rights). Only a hash is kept.
CREATE TABLE public.feed_slack_connects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('state', 'link')),
  token_hash text NOT NULL UNIQUE,
  link_id uuid REFERENCES public.feed_slack_connects(id) ON DELETE CASCADE,
  created_by uuid,
  redirect_uri text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.feed_slack_connects FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.feed_slack_connects TO service_role;
ALTER TABLE public.feed_slack_connects ENABLE ROW LEVEL SECURITY;
CREATE INDEX feed_slack_connects_topic_idx ON public.feed_slack_connects (topic_id, kind);