
INSERT INTO public.feature_flags(flag_name, enabled, description) VALUES ('agencies', true, 'Agency accounts: credit pots, per-feed allowance and pauses. Off = agency rules ignored.')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.agencies_enabled() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT coalesce((SELECT enabled FROM public.feature_flags WHERE flag_name = 'agencies' LIMIT 1), false) $$;

CREATE TABLE public.agencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  currency text NOT NULL CHECK (currency IN ('GBP','SEK')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','hold')),
  hold_message text,
  pot_balance integer NOT NULL DEFAULT 0,
  is_test boolean NOT NULL DEFAULT false,
  stripe_customer_id text,
  stripe_subscription_id text,
  sub_status text,
  sub_period_start timestamptz,
  sub_period_end timestamptz,
  sub_quantity integer,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.agency_members (
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'staff' CHECK (role IN ('admin','staff')),
  added_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, user_id)
);
CREATE INDEX agency_members_user_idx ON public.agency_members(user_id);
CREATE TABLE public.agency_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'staff' CHECK (role IN ('admin','staff')),
  invited_by uuid,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX agency_invites_open_idx ON public.agency_invites(agency_id, lower(email)) WHERE accepted_at IS NULL;
CREATE TABLE public.agency_feeds (
  topic_id uuid PRIMARY KEY REFERENCES public.topics(id) ON DELETE CASCADE,
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  client_name text,
  allowance_balance integer NOT NULL DEFAULT 0,
  allowance_period text,
  allocation_balance integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agency_feeds_agency_idx ON public.agency_feeds(agency_id);
CREATE TABLE public.agency_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  topic_id uuid,
  kind text NOT NULL CHECK (kind IN ('topup','allocate','move_out','move_in','allowance','spend','reversal','shortfall_flag','note')),
  credits integer NOT NULL,
  pot_after integer,
  feed_after integer,
  allowance_after integer,
  source text,
  spend_kind text,
  stripe_ref text,
  amount_paid numeric,
  currency text,
  invoice_ref text,
  note text,
  actor_id uuid,
  ref_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agency_ledger_agency_idx ON public.agency_ledger(agency_id, created_at DESC);
CREATE INDEX agency_ledger_topic_idx ON public.agency_ledger(topic_id, created_at DESC);
CREATE TABLE public.agency_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  topic_id uuid,
  level text NOT NULL CHECK (level IN ('80','100','hold','unhold','unpaid','shortfall')),
  period text NOT NULL,
  message text,
  emailed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX agency_alerts_once_idx ON public.agency_alerts(agency_id, coalesce(topic_id, '00000000-0000-0000-0000-000000000000'::uuid), level, period);
CREATE TABLE public.agency_overheads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service text NOT NULL,
  monthly_cost numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  curatr_share_pct numeric NOT NULL DEFAULT 100,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.agencies, public.agency_members, public.agency_invites, public.agency_feeds, public.agency_ledger, public.agency_alerts, public.agency_overheads TO service_role;
GRANT SELECT ON public.agencies, public.agency_members, public.agency_feeds, public.agency_ledger, public.agency_alerts TO authenticated;
ALTER TABLE public.agencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_feeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_overheads ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_agency_member(p_agency uuid, p_admin_only boolean DEFAULT false) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM public.agency_members m WHERE m.agency_id = p_agency AND m.user_id = (SELECT auth.uid()) AND (NOT p_admin_only OR m.role = 'admin')) $$;
REVOKE EXECUTE ON FUNCTION public.is_agency_member(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_agency_member(uuid, boolean) TO authenticated, service_role;

CREATE POLICY "Members read their agency" ON public.agencies FOR SELECT TO authenticated USING (public.is_agency_member(id) OR public.is_internal_or_admin());
CREATE POLICY "Members read their colleagues" ON public.agency_members FOR SELECT TO authenticated USING (public.is_agency_member(agency_id) OR public.is_internal_or_admin());
CREATE POLICY "Members read their feeds" ON public.agency_feeds FOR SELECT TO authenticated USING (public.is_agency_member(agency_id) OR public.is_internal_or_admin());
CREATE POLICY "Members read their ledger" ON public.agency_ledger FOR SELECT TO authenticated USING (public.is_agency_member(agency_id) OR public.is_internal_or_admin());
CREATE POLICY "Members read their alerts" ON public.agency_alerts FOR SELECT TO authenticated USING (public.is_agency_member(agency_id) OR public.is_internal_or_admin());

-- Feed access: agency members manage their agency's feeds (on top of today's rules).
CREATE OR REPLACE FUNCTION public.can_manage_topic(p_topic_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (SELECT auth.role()) IS NULL
      OR (SELECT auth.role()) = 'service_role'
      OR ((SELECT auth.uid()) IS NOT NULL AND (
           public.has_role((SELECT auth.uid()), 'admin')
        OR public.has_role((SELECT auth.uid()), 'superadmin')
        OR EXISTS (SELECT 1 FROM public.topics t WHERE t.id = p_topic_id AND t.created_by = (SELECT auth.uid()))
        OR (public.agencies_enabled() AND EXISTS (
             SELECT 1 FROM public.agency_feeds f JOIN public.agency_members m ON m.agency_id = f.agency_id
             WHERE f.topic_id = p_topic_id AND m.user_id = (SELECT auth.uid())))
      ))
$function$;

-- Ledger writer (internal).
CREATE OR REPLACE FUNCTION public._agency_log(p_agency uuid, p_topic uuid, p_kind text, p_credits int, p_ref text, p_extra jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_pot int; v_alloc int; v_allow int;
BEGIN
  SELECT pot_balance INTO v_pot FROM agencies WHERE id = p_agency;
  IF p_topic IS NOT NULL THEN SELECT allocation_balance, allowance_balance INTO v_alloc, v_allow FROM agency_feeds WHERE topic_id = p_topic; END IF;
  INSERT INTO agency_ledger(agency_id, topic_id, kind, credits, pot_after, feed_after, allowance_after, source, spend_kind, stripe_ref, amount_paid, currency, invoice_ref, note, actor_id, ref_id)
  VALUES (p_agency, p_topic, p_kind, p_credits, v_pot, v_alloc, v_allow, p_extra->>'source', p_extra->>'spend_kind', p_extra->>'stripe_ref',
          nullif(p_extra->>'amount_paid','')::numeric, p_extra->>'currency', p_extra->>'invoice_ref', p_extra->>'note', (SELECT auth.uid()), p_ref);
END $$;
REVOKE EXECUTE ON FUNCTION public._agency_log(uuid, uuid, text, int, text, jsonb) FROM public, anon, authenticated;

-- Alerts (internal): once per agency/feed/level/period.
CREATE OR REPLACE FUNCTION public._agency_alert(p_agency uuid, p_topic uuid, p_level text, p_period text, p_message text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO agency_alerts(agency_id, topic_id, level, period, message) VALUES (p_agency, p_topic, p_level, p_period, p_message)
  ON CONFLICT DO NOTHING
$$;
REVOKE EXECUTE ON FUNCTION public._agency_alert(uuid, uuid, text, text, text) FROM public, anon, authenticated;

-- Admin: create agency.
CREATE OR REPLACE FUNCTION public.agency_create(p_name text, p_currency text, p_admin_email text, p_is_test boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF p_currency NOT IN ('GBP','SEK') OR coalesce(trim(p_name),'') = '' THEN RAISE EXCEPTION 'Invalid agency'; END IF;
  INSERT INTO agencies(name, currency, is_test, created_by) VALUES (trim(p_name), p_currency, p_is_test, (SELECT auth.uid())) RETURNING id INTO v_id;
  IF coalesce(trim(p_admin_email),'') <> '' THEN
    INSERT INTO agency_invites(agency_id, email, role, invited_by) VALUES (v_id, lower(trim(p_admin_email)), 'admin', (SELECT auth.uid()));
  END IF;
  PERFORM _agency_log(v_id, NULL, 'note', 0, NULL, jsonb_build_object('note', 'Agency created'));
  RETURN v_id;
END $$;

-- Shared top-up (card + invoice). System or admin only; idempotent on ref.
CREATE OR REPLACE FUNCTION public.agency_credit_topup(p_agency uuid, p_credits int, p_source text, p_ref text, p_amount_paid numeric DEFAULT NULL, p_currency text DEFAULT NULL, p_stripe_ref text DEFAULT NULL, p_invoice_ref text DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF p_credits IS NULL OR p_credits <= 0 THEN RAISE EXCEPTION 'Credits must be positive'; END IF;
  IF p_source NOT IN ('card','invoice') OR coalesce(p_ref,'') = '' THEN RAISE EXCEPTION 'Invalid top-up'; END IF;
  IF EXISTS (SELECT 1 FROM agency_ledger WHERE ref_id = p_ref) THEN RETURN jsonb_build_object('success', true, 'duplicate', true); END IF;
  PERFORM 1 FROM agencies WHERE id = p_agency FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agency not found'; END IF;
  UPDATE agencies SET pot_balance = pot_balance + p_credits, updated_at = now() WHERE id = p_agency;
  PERFORM _agency_log(p_agency, NULL, 'topup', p_credits, p_ref, jsonb_build_object('source', p_source, 'amount_paid', p_amount_paid, 'currency', p_currency, 'stripe_ref', p_stripe_ref, 'invoice_ref', p_invoice_ref, 'note', p_note));
  DELETE FROM agency_alerts WHERE agency_id = p_agency AND topic_id IS NULL AND level IN ('80','100') AND emailed_at IS NULL AND false; -- history kept
  RETURN jsonb_build_object('success', true);
END $$;

-- Monthly included credits per feed for a paid period (system only, idempotent per feed+period).
CREATE OR REPLACE FUNCTION public.agency_grant_allowance(p_agency uuid, p_period text, p_credits int DEFAULT 1000)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE f record; n int := 0;
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF p_credits <= 0 OR coalesce(p_period,'') = '' THEN RAISE EXCEPTION 'Invalid allowance'; END IF;
  FOR f IN SELECT af.topic_id FROM agency_feeds af JOIN topics t ON t.id = af.topic_id
           WHERE af.agency_id = p_agency AND coalesce(t.is_archived,false) = false AND coalesce(t.is_active,true)
           AND coalesce(af.allowance_period,'') <> p_period FOR UPDATE OF af LOOP
    UPDATE agency_feeds SET allowance_balance = p_credits, allowance_period = p_period WHERE topic_id = f.topic_id;
    PERFORM _agency_log(p_agency, f.topic_id, 'allowance', p_credits, 'allowance:' || f.topic_id || ':' || p_period, jsonb_build_object('note', 'Included credits for ' || p_period));
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Staff: move credits pot<->feed or feed->feed. Positive only; never below zero at the source.
CREATE OR REPLACE FUNCTION public.agency_allocate(p_agency uuid, p_from_topic uuid, p_to_topic uuid, p_credits int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_src int; v_ref text := gen_random_uuid()::text;
BEGIN
  IF NOT (public.is_agency_member(p_agency) OR public.is_internal_or_admin()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF p_credits IS NULL OR p_credits <= 0 THEN RAISE EXCEPTION 'Credits must be positive'; END IF;
  IF p_from_topic IS NOT DISTINCT FROM p_to_topic THEN RAISE EXCEPTION 'Pick two different places'; END IF;
  IF p_from_topic IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agency_feeds WHERE topic_id = p_from_topic AND agency_id = p_agency) THEN RAISE EXCEPTION 'Feed not in this agency'; END IF;
  IF p_to_topic IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agency_feeds WHERE topic_id = p_to_topic AND agency_id = p_agency) THEN RAISE EXCEPTION 'Feed not in this agency'; END IF;
  PERFORM 1 FROM agencies WHERE id = p_agency FOR UPDATE;
  IF p_from_topic IS NULL THEN SELECT pot_balance INTO v_src FROM agencies WHERE id = p_agency;
  ELSE SELECT allocation_balance INTO v_src FROM agency_feeds WHERE topic_id = p_from_topic FOR UPDATE; END IF;
  IF v_src < p_credits THEN RAISE EXCEPTION 'Not enough credits to move'; END IF;
  IF p_from_topic IS NULL THEN UPDATE agencies SET pot_balance = pot_balance - p_credits WHERE id = p_agency;
  ELSE UPDATE agency_feeds SET allocation_balance = allocation_balance - p_credits WHERE topic_id = p_from_topic; END IF;
  IF p_to_topic IS NULL THEN UPDATE agencies SET pot_balance = pot_balance + p_credits WHERE id = p_agency;
  ELSE UPDATE agency_feeds SET allocation_balance = allocation_balance + p_credits WHERE topic_id = p_to_topic; END IF;
  IF p_from_topic IS NULL THEN PERFORM _agency_log(p_agency, p_to_topic, 'allocate', p_credits, v_ref, '{"source":"staff"}');
  ELSE
    PERFORM _agency_log(p_agency, p_from_topic, 'move_out', -p_credits, v_ref || ':out', '{"source":"staff"}');
    PERFORM _agency_log(p_agency, p_to_topic, 'move_in', p_credits, v_ref || ':in', '{"source":"staff"}');
  END IF;
  RETURN jsonb_build_object('success', true);
END $$;

-- Spend (system only): included credits first, then the feed's allocation; full amount always recorded.
CREATE OR REPLACE FUNCTION public.agency_spend(p_topic uuid, p_credits int, p_ref text, p_kind text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE f record; v_from_allow int; v_after int; v_month text := to_char(now(), 'YYYY-MM'); v_name text;
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF NOT public.agencies_enabled() THEN RETURN jsonb_build_object('agency', false); END IF;
  SELECT * INTO f FROM agency_feeds WHERE topic_id = p_topic FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('agency', false); END IF;
  IF p_credits IS NULL OR p_credits <= 0 OR p_kind = 'gather' THEN RETURN jsonb_build_object('agency', true, 'charged', 0); END IF;
  IF p_ref IS NOT NULL AND EXISTS (SELECT 1 FROM agency_ledger WHERE ref_id = 'spend:' || p_ref) THEN RETURN jsonb_build_object('agency', true, 'duplicate', true); END IF;
  v_from_allow := least(greatest(f.allowance_balance, 0), p_credits);
  UPDATE agency_feeds SET allowance_balance = allowance_balance - v_from_allow,
                          allocation_balance = allocation_balance - (p_credits - v_from_allow)
   WHERE topic_id = p_topic RETURNING allocation_balance INTO v_after;
  PERFORM _agency_log(f.agency_id, p_topic, 'spend', -p_credits, CASE WHEN p_ref IS NULL THEN NULL ELSE 'spend:' || p_ref END, jsonb_build_object('spend_kind', p_kind, 'source', 'system'));
  SELECT name INTO v_name FROM topics WHERE id = p_topic;
  -- Warnings: feed's own credits (included + allocated) at 80% used, then empty.
  IF (f.allowance_balance - v_from_allow) + v_after <= 0 THEN
    PERFORM _agency_alert(f.agency_id, p_topic, '100', v_month || ':' || coalesce(f.allowance_period,'') || ':' || (SELECT count(*) FROM agency_ledger WHERE topic_id = p_topic AND kind IN ('allocate','move_in','allowance')),
      v_name || ' is out of credits. New stories and pictures are paused. Your live feed stays up. Buy credits or move some to this feed.');
  ELSIF (f.allowance_balance - v_from_allow) + v_after <= 0.2 * greatest(coalesce((SELECT sum(credits) FROM agency_ledger WHERE topic_id = p_topic AND kind IN ('allocate','move_in','allowance') AND created_at > coalesce((SELECT max(created_at) FROM agency_ledger WHERE topic_id = p_topic AND kind = 'allowance'), 'epoch')), 0) + greatest(f.allowance_balance,0), 1) THEN
    PERFORM _agency_alert(f.agency_id, p_topic, '80', v_month || ':' || coalesce(f.allowance_period,'') || ':' || (SELECT count(*) FROM agency_ledger WHERE topic_id = p_topic AND kind IN ('allocate','move_in','allowance')),
      v_name || ' has used 80% of its credits. If it runs out, new stories stop arriving and being written, and pictures stop being made. Published stories and the live feed stay up.');
  END IF;
  RETURN jsonb_build_object('agency', true, 'charged', p_credits, 'from_allowance', v_from_allow);
END $$;

-- Why an agency feed's automatic paid work is paused (null = runs, or not an agency feed).
CREATE OR REPLACE FUNCTION public.agency_feed_pause_reason(p_topic uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN NOT public.agencies_enabled() OR f.topic_id IS NULL THEN NULL
    WHEN a.status = 'hold' THEN 'agency_hold'
    WHEN a.stripe_subscription_id IS NOT NULL AND coalesce(a.sub_status,'') NOT IN ('active','trialing') THEN 'agency_unpaid'
    WHEN f.allowance_balance + f.allocation_balance <= 0 THEN 'agency_empty'
    ELSE NULL END
  FROM (SELECT p_topic AS id) x
  LEFT JOIN agency_feeds f ON f.topic_id = x.id
  LEFT JOIN agencies a ON a.id = f.agency_id
$$;

-- Admin: hold / lift hold.
CREATE OR REPLACE FUNCTION public.agency_set_hold(p_agency uuid, p_hold boolean, p_message text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_name text;
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE agencies SET status = CASE WHEN p_hold THEN 'hold' ELSE 'active' END, hold_message = CASE WHEN p_hold THEN p_message ELSE NULL END, updated_at = now()
   WHERE id = p_agency RETURNING name INTO v_name;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agency not found'; END IF;
  PERFORM _agency_log(p_agency, NULL, 'note', 0, NULL, jsonb_build_object('note', CASE WHEN p_hold THEN 'Account hold: ' || coalesce(p_message,'') ELSE 'Hold lifted' END));
  PERFORM _agency_alert(p_agency, NULL, CASE WHEN p_hold THEN 'hold' ELSE 'unhold' END, now()::text,
    CASE WHEN p_hold THEN v_name || ' is on hold. New stories and pictures are paused on all feeds. Live feeds stay up.' || coalesce(' ' || p_message, '')
         ELSE v_name || ' is no longer on hold. New stories and pictures start again.' END);
  RETURN jsonb_build_object('success', true);
END $$;

-- Admin: attach / detach a feed.
CREATE OR REPLACE FUNCTION public.agency_attach_feed(p_topic uuid, p_agency uuid, p_client_name text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  INSERT INTO agency_feeds(topic_id, agency_id, client_name) VALUES (p_topic, p_agency, p_client_name);
  PERFORM _agency_log(p_agency, p_topic, 'note', 0, NULL, '{"note":"Feed joined the agency"}');
  RETURN jsonb_build_object('success', true);
END $$;
CREATE OR REPLACE FUNCTION public.agency_detach_feed(p_topic uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE f record;
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO f FROM agency_feeds WHERE topic_id = p_topic FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false); END IF;
  IF f.allocation_balance > 0 THEN
    UPDATE agencies SET pot_balance = pot_balance + f.allocation_balance WHERE id = f.agency_id;
    UPDATE agency_feeds SET allocation_balance = 0 WHERE topic_id = p_topic;
    PERFORM _agency_log(f.agency_id, p_topic, 'move_out', -f.allocation_balance, NULL, '{"note":"Returned to pot on leaving"}');
  END IF;
  PERFORM _agency_log(f.agency_id, p_topic, 'note', 0, NULL, '{"note":"Feed left the agency"}');
  DELETE FROM agency_feeds WHERE topic_id = p_topic;
  RETURN jsonb_build_object('success', true);
END $$;

-- Feeds created by agency staff join their agency (only when they belong to exactly one).
CREATE OR REPLACE FUNCTION public.agency_auto_join_feed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_agency uuid; v_n int;
BEGIN
  IF NEW.created_by IS NULL OR NOT public.agencies_enabled() THEN RETURN NEW; END IF;
  SELECT count(*), min(agency_id::text)::uuid INTO v_n, v_agency FROM agency_members WHERE user_id = NEW.created_by;
  IF v_n = 1 THEN
    INSERT INTO agency_feeds(topic_id, agency_id, client_name) VALUES (NEW.id, v_agency, NEW.name) ON CONFLICT DO NOTHING;
    PERFORM _agency_log(v_agency, NEW.id, 'note', 0, NULL, '{"note":"New feed joined the agency"}');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER topics_agency_auto_join AFTER INSERT ON public.topics FOR EACH ROW EXECUTE FUNCTION public.agency_auto_join_feed();

-- Agency admins: invite and remove colleagues.
CREATE OR REPLACE FUNCTION public.agency_invite(p_agency uuid, p_email text, p_role text DEFAULT 'staff')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (public.is_agency_member(p_agency, true) OR public.is_internal_or_admin()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF p_role NOT IN ('admin','staff') OR position('@' in coalesce(p_email,'')) = 0 THEN RAISE EXCEPTION 'Invalid invite'; END IF;
  INSERT INTO agency_invites(agency_id, email, role, invited_by) VALUES (p_agency, lower(trim(p_email)), p_role, (SELECT auth.uid()))
  ON CONFLICT (agency_id, lower(email)) WHERE accepted_at IS NULL DO UPDATE SET role = EXCLUDED.role;
  RETURN jsonb_build_object('success', true);
END $$;
CREATE OR REPLACE FUNCTION public.agency_remove_member(p_agency uuid, p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (public.is_agency_member(p_agency, true) OR public.is_internal_or_admin()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF (SELECT role FROM agency_members WHERE agency_id = p_agency AND user_id = p_user) = 'admin'
     AND (SELECT count(*) FROM agency_members WHERE agency_id = p_agency AND role = 'admin') <= 1 THEN
    RAISE EXCEPTION 'An agency needs at least one admin';
  END IF;
  DELETE FROM agency_members WHERE agency_id = p_agency AND user_id = p_user;
  RETURN jsonb_build_object('success', true);
END $$;
CREATE OR REPLACE FUNCTION public.agency_cancel_invite(p_invite uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_agency uuid;
BEGIN
  SELECT agency_id INTO v_agency FROM agency_invites WHERE id = p_invite AND accepted_at IS NULL;
  IF v_agency IS NULL OR NOT (public.is_agency_member(v_agency, true) OR public.is_internal_or_admin()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  DELETE FROM agency_invites WHERE id = p_invite;
  RETURN jsonb_build_object('success', true);
END $$;

-- Signed-in user claims invites for their CONFIRMED email.
CREATE OR REPLACE FUNCTION public.agency_claim_invites() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_email text; i record; n int := 0;
BEGIN
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = (SELECT auth.uid()) AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN 0; END IF;
  FOR i IN SELECT * FROM agency_invites WHERE lower(email) = v_email AND accepted_at IS NULL FOR UPDATE LOOP
    INSERT INTO agency_members(agency_id, user_id, role, added_by) VALUES (i.agency_id, (SELECT auth.uid()), i.role, i.invited_by)
    ON CONFLICT (agency_id, user_id) DO UPDATE SET role = CASE WHEN EXCLUDED.role = 'admin' THEN 'admin' ELSE agency_members.role END;
    UPDATE agency_invites SET accepted_at = now() WHERE id = i.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Refund / dispute (system only): reverse only unspent credits; flag any shortfall.
CREATE OR REPLACE FUNCTION public.agency_reverse_topup(p_agency uuid, p_credits int, p_ref text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_left int := p_credits; v_take int; f record; v_pot int;
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF p_credits <= 0 THEN RAISE EXCEPTION 'Credits must be positive'; END IF;
  IF EXISTS (SELECT 1 FROM agency_ledger WHERE ref_id = p_ref) THEN RETURN jsonb_build_object('success', true, 'duplicate', true); END IF;
  SELECT pot_balance INTO v_pot FROM agencies WHERE id = p_agency FOR UPDATE;
  v_take := least(greatest(v_pot,0), v_left);
  IF v_take > 0 THEN
    UPDATE agencies SET pot_balance = pot_balance - v_take WHERE id = p_agency;
    PERFORM _agency_log(p_agency, NULL, 'reversal', -v_take, p_ref, jsonb_build_object('note', coalesce(p_note,'Refund')));
    v_left := v_left - v_take;
  END IF;
  FOR f IN SELECT topic_id, allocation_balance FROM agency_feeds WHERE agency_id = p_agency AND allocation_balance > 0 ORDER BY allocation_balance DESC FOR UPDATE LOOP
    EXIT WHEN v_left <= 0;
    v_take := least(f.allocation_balance, v_left);
    UPDATE agency_feeds SET allocation_balance = allocation_balance - v_take WHERE topic_id = f.topic_id;
    PERFORM _agency_log(p_agency, f.topic_id, 'reversal', -v_take, p_ref || ':' || f.topic_id, jsonb_build_object('note', coalesce(p_note,'Refund')));
    v_left := v_left - v_take;
  END LOOP;
  IF v_left > 0 THEN
    PERFORM _agency_log(p_agency, NULL, 'shortfall_flag', -v_left, p_ref || ':shortfall', jsonb_build_object('note', v_left || ' refunded credits were already spent'));
    PERFORM _agency_alert(p_agency, NULL, 'shortfall', p_ref, v_left || ' refunded credits had already been spent.');
  END IF;
  IF v_left = p_credits AND v_take IS NULL THEN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM agency_ledger WHERE ref_id = p_ref) THEN
    PERFORM _agency_log(p_agency, NULL, 'note', 0, p_ref, jsonb_build_object('note', 'Refund processed'));
  END IF;
  RETURN jsonb_build_object('success', true, 'shortfall', v_left);
END $$;

-- Reads.
CREATE OR REPLACE FUNCTION public.agency_overview(p_agency uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v jsonb;
BEGIN
  IF NOT (public.is_agency_member(p_agency) OR public.is_internal_or_admin()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'agency', (SELECT to_jsonb(a) - 'stripe_customer_id' FROM agencies a WHERE a.id = p_agency),
    'my_role', (SELECT role FROM agency_members WHERE agency_id = p_agency AND user_id = (SELECT auth.uid())),
    'feeds', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'topic_id', f.topic_id, 'name', t.name, 'slug', t.slug, 'client_name', f.client_name,
        'allowance', f.allowance_balance, 'allocation', f.allocation_balance, 'archived', coalesce(t.is_archived,false),
        'pause', public.agency_feed_pause_reason(f.topic_id),
        'used_month', coalesce((SELECT -sum(l.credits) FROM agency_ledger l WHERE l.topic_id = f.topic_id AND l.kind = 'spend' AND l.created_at >= date_trunc('month', now())), 0)
      ) ORDER BY t.name) FROM agency_feeds f JOIN topics t ON t.id = f.topic_id WHERE f.agency_id = p_agency), '[]'::jsonb),
    'members', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', m.user_id, 'role', m.role, 'email', u.email)) FROM agency_members m LEFT JOIN auth.users u ON u.id = m.user_id WHERE m.agency_id = p_agency), '[]'::jsonb),
    'invites', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role)) FROM agency_invites i WHERE i.agency_id = p_agency AND i.accepted_at IS NULL), '[]'::jsonb),
    'alerts', coalesce((SELECT jsonb_agg(x) FROM (SELECT jsonb_build_object('level', level, 'topic_id', topic_id, 'message', message, 'created_at', created_at) x FROM agency_alerts WHERE agency_id = p_agency ORDER BY created_at DESC LIMIT 10) s), '[]'::jsonb)
  ) INTO v;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.agency_ledger_page(p_agency uuid, p_limit int DEFAULT 100) RETURNS SETOF public.agency_ledger
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (public.is_agency_member(p_agency) OR public.is_internal_or_admin()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT * FROM agency_ledger WHERE agency_id = p_agency ORDER BY created_at DESC LIMIT least(greatest(p_limit,1), 1000);
END $$;

-- Spend per feed per month by kind, with shadow "would have cost" credits from usage_events.
CREATE OR REPLACE FUNCTION public.agency_spend_report(p_agency uuid, p_month date) RETURNS TABLE(topic_id uuid, feed_name text, client_name text, spend_kind text, credits bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (public.is_agency_member(p_agency) OR public.is_internal_or_admin()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT l.topic_id, t.name, f.client_name, coalesce(l.spend_kind,'other'), -sum(l.credits)::bigint
    FROM agency_ledger l JOIN topics t ON t.id = l.topic_id LEFT JOIN agency_feeds f ON f.topic_id = l.topic_id
    WHERE l.agency_id = p_agency AND l.kind = 'spend'
      AND l.created_at >= date_trunc('month', p_month) AND l.created_at < date_trunc('month', p_month) + interval '1 month'
    GROUP BY 1,2,3,4 ORDER BY 2,4;
END $$;

-- The agencies the caller belongs to (for the agency screen).
CREATE OR REPLACE FUNCTION public.my_agencies() RETURNS TABLE(agency_id uuid, name text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT a.id, a.name, m.role FROM agency_members m JOIN agencies a ON a.id = m.agency_id WHERE m.user_id = (SELECT auth.uid()) ORDER BY a.name
$$;

-- Admin cross-agency view + overheads + monthly margin inputs.
CREATE OR REPLACE FUNCTION public.admin_agencies_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'agencies', coalesce((SELECT jsonb_agg(jsonb_build_object(
       'id', a.id, 'name', a.name, 'currency', a.currency, 'status', a.status, 'hold_message', a.hold_message, 'is_test', a.is_test,
       'pot', a.pot_balance, 'sub_status', a.sub_status, 'sub_quantity', a.sub_quantity,
       'feeds', (SELECT count(*) FROM agency_feeds f WHERE f.agency_id = a.id),
       'allocated', (SELECT coalesce(sum(allocation_balance),0) FROM agency_feeds f WHERE f.agency_id = a.id),
       'spent_month', (SELECT coalesce(-sum(credits),0) FROM agency_ledger l WHERE l.agency_id = a.id AND l.kind = 'spend' AND l.created_at >= date_trunc('month', now())),
       'paid_month', (SELECT coalesce(sum(amount_paid),0) FROM agency_ledger l WHERE l.agency_id = a.id AND l.amount_paid IS NOT NULL AND l.created_at >= date_trunc('month', now())),
       'warnings', (SELECT count(*) FROM agency_alerts al WHERE al.agency_id = a.id AND al.created_at >= date_trunc('month', now())),
       'shortfalls', (SELECT count(*) FROM agency_ledger l WHERE l.agency_id = a.id AND l.kind = 'shortfall_flag')
     ) ORDER BY a.name) FROM agencies a), '[]'::jsonb),
    'overheads', coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.service) FROM agency_overheads o), '[]'::jsonb),
    'provider_usd_month', (SELECT coalesce(sum(cost_usd),0) FROM api_usage u WHERE u.created_at >= date_trunc('month', now()) AND u.topic_id IN (SELECT topic_id FROM agency_feeds))
  );
END $$;

CREATE OR REPLACE FUNCTION public.admin_save_overhead(p_id uuid, p_service text, p_cost numeric, p_currency text, p_share numeric, p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v uuid;
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF p_cost < 0 OR p_share < 0 OR p_share > 100 THEN RAISE EXCEPTION 'Invalid overhead'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO agency_overheads(service, monthly_cost, currency, curatr_share_pct, notes) VALUES (p_service, p_cost, p_currency, p_share, p_notes) RETURNING id INTO v;
  ELSE
    UPDATE agency_overheads SET service = p_service, monthly_cost = p_cost, currency = p_currency, curatr_share_pct = p_share, notes = p_notes, updated_at = now() WHERE id = p_id RETURNING id INTO v;
  END IF;
  RETURN v;
END $$;

-- System: billing state from Stripe.
CREATE OR REPLACE FUNCTION public.agency_set_billing(p_agency uuid, p_customer text, p_subscription text, p_status text, p_start timestamptz, p_end timestamptz, p_quantity int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_old text; v_name text;
BEGIN
  IF NOT public.is_internal_or_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT sub_status, name INTO v_old, v_name FROM agencies WHERE id = p_agency;
  UPDATE agencies SET stripe_customer_id = coalesce(p_customer, stripe_customer_id), stripe_subscription_id = coalesce(p_subscription, stripe_subscription_id),
         sub_status = p_status, sub_period_start = p_start, sub_period_end = p_end, sub_quantity = p_quantity, updated_at = now() WHERE id = p_agency;
  IF coalesce(v_old,'') IN ('active','trialing') AND coalesce(p_status,'') NOT IN ('active','trialing') THEN
    PERFORM _agency_alert(p_agency, NULL, 'unpaid', coalesce(p_end::text, now()::text),
      v_name || '''s card payment did not go through. New stories and pictures are paused on all feeds. Live feeds stay up. Update the card to restart.');
  END IF;
END $$;

-- Lock down execution.
DO $$ DECLARE fn text; BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'agency_credit_topup(uuid,integer,text,text,numeric,text,text,text,text)', 'agency_grant_allowance(uuid,text,integer)',
    'agency_spend(uuid,integer,text,text)', 'agency_reverse_topup(uuid,integer,text,text)', 'agency_set_billing(uuid,text,text,text,timestamptz,timestamptz,integer)',
    'agency_feed_pause_reason(uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM public, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', fn);
  END LOOP;
  FOREACH fn IN ARRAY ARRAY[
    'agency_create(text,text,text,boolean)', 'agency_allocate(uuid,uuid,uuid,integer)', 'agency_set_hold(uuid,boolean,text)',
    'agency_attach_feed(uuid,uuid,text)', 'agency_detach_feed(uuid)', 'agency_invite(uuid,text,text)', 'agency_remove_member(uuid,uuid)',
    'agency_cancel_invite(uuid)', 'agency_claim_invites()', 'agency_overview(uuid)', 'agency_ledger_page(uuid,integer)',
    'agency_spend_report(uuid,date)', 'my_agencies()', 'admin_agencies_overview()', 'admin_save_overhead(uuid,text,numeric,text,numeric,text)', 'agencies_enabled()'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM public, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', fn);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.agency_auto_join_feed() FROM public, anon, authenticated;
