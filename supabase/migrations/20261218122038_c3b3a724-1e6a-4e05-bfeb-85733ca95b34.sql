-- One rule for "may publish publicly".
CREATE OR REPLACE FUNCTION public.can_publish_publicly(p_owner uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
  SELECT p_owner IS NOT NULL AND (
    NOT public.billing_enforced_for(p_owner)
    OR public.has_pro_access(p_owner)
    OR coalesce((SELECT billing_exempt FROM public.user_credits WHERE user_id = p_owner), false)
  )
$fn$;
REVOKE ALL ON FUNCTION public.can_publish_publicly(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_publish_publicly(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.set_topic_distribution(p_topic_id uuid, p_field text, p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_owner uuid;
  v_allowed boolean;
BEGIN
  SELECT created_by INTO v_owner FROM public.topics WHERE id = p_topic_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  v_allowed := v_owner = (select auth.uid()) OR public.has_role((select auth.uid()), 'admin'::public.app_role) OR public.has_role((select auth.uid()), 'superadmin'::public.app_role);
  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF p_field NOT IN ('is_public', 'email_subscriptions_enabled', 'rss_enabled', 'public_widget_builder_enabled', 'mcp_enabled', 'audio_briefings_daily_enabled', 'audio_briefings_weekly_enabled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_field');
  END IF;

  IF p_enabled AND NOT public.can_publish_publicly(v_owner) THEN
    RETURN jsonb_build_object('success', false, 'error', 'pro_required');
  END IF;

  IF p_field = 'is_public' THEN
    UPDATE public.topics SET is_public = p_enabled, is_active = p_enabled, updated_at = now() WHERE id = p_topic_id;
  ELSIF p_field = 'email_subscriptions_enabled' THEN
    UPDATE public.topics SET email_subscriptions_enabled = p_enabled, updated_at = now() WHERE id = p_topic_id;
  ELSIF p_field = 'rss_enabled' THEN
    UPDATE public.topics SET rss_enabled = p_enabled, updated_at = now() WHERE id = p_topic_id;
  ELSIF p_field = 'public_widget_builder_enabled' THEN
    UPDATE public.topics SET public_widget_builder_enabled = p_enabled, updated_at = now() WHERE id = p_topic_id;
  ELSIF p_field = 'mcp_enabled' THEN
    UPDATE public.topics SET mcp_enabled = p_enabled, updated_at = now() WHERE id = p_topic_id;
  ELSIF p_field = 'audio_briefings_daily_enabled' THEN
    UPDATE public.topics SET audio_briefings_daily_enabled = p_enabled, updated_at = now() WHERE id = p_topic_id;
  ELSE
    UPDATE public.topics SET audio_briefings_weekly_enabled = p_enabled, updated_at = now() WHERE id = p_topic_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'field', p_field, 'enabled', p_enabled);
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_paid_distribution()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := (select auth.uid());
  v_owner uuid := NEW.created_by;
BEGIN
  -- System jobs (no signed-in user) and admins are not gated.
  IF v_uid IS NULL OR public.has_role(v_uid, 'admin'::public.app_role) OR public.has_role(v_uid, 'superadmin'::public.app_role) THEN
    RETURN NEW;
  END IF;
  IF v_owner IS NULL OR public.can_publish_publicly(v_owner) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.is_public := false;
    NEW.email_subscriptions_enabled := false;
    NEW.rss_enabled := false;
    NEW.public_widget_builder_enabled := false;
    NEW.mcp_enabled := false;
    RETURN NEW;
  END IF;

  IF (coalesce(NEW.is_public,false) AND NOT coalesce(OLD.is_public,false))
     OR (coalesce(NEW.email_subscriptions_enabled,false) AND NOT coalesce(OLD.email_subscriptions_enabled,false))
     OR (coalesce(NEW.rss_enabled,false) AND NOT coalesce(OLD.rss_enabled,false))
     OR (coalesce(NEW.public_widget_builder_enabled,false) AND NOT coalesce(OLD.public_widget_builder_enabled,false))
     OR (coalesce(NEW.mcp_enabled,false) AND NOT coalesce(OLD.mcp_enabled,false)) THEN
    RAISE EXCEPTION 'pro_required' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

-- Audit trail for Billing exempt.
CREATE TABLE public.billing_exempt_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  exempt boolean NOT NULL,
  changed_by uuid,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.billing_exempt_changes TO service_role;
ALTER TABLE public.billing_exempt_changes ENABLE ROW LEVEL SECURITY;
CREATE INDEX billing_exempt_changes_user_idx ON public.billing_exempt_changes (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.admin_set_billing_exempt(p_user uuid, p_exempt boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE v_uid uuid := (select auth.uid()); v_at timestamptz := now();
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = v_uid AND role = 'superadmin') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_user IS NULL OR p_exempt IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user) THEN
    RAISE EXCEPTION 'Account not found' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.user_credits(user_id, credits_balance, total_credits_purchased, total_credits_used, billing_exempt)
  VALUES (p_user, 0, 0, 0, p_exempt)
  ON CONFLICT (user_id) DO UPDATE SET billing_exempt = p_exempt, updated_at = v_at;
  INSERT INTO public.billing_exempt_changes(user_id, exempt, changed_by, created_at) VALUES (p_user, p_exempt, v_uid, v_at);
  RETURN jsonb_build_object('billing_exempt', p_exempt, 'exempt_changed_at', v_at,
    'exempt_changed_by', (SELECT email FROM auth.users WHERE id = v_uid));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_set_billing_exempt(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_billing_exempt(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_customer_directory(p_query text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE q text := lower(trim(coalesce(p_query, ''))); out jsonb;
BEGIN
  IF NOT public.has_role((select auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF length(q) < 2 THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(row ORDER BY row->>'email'), '[]'::jsonb) INTO out FROM (
    SELECT jsonb_build_object(
      'user_id', u.id, 'email', u.email, 'joined', u.created_at,
      'plan', CASE WHEN EXISTS (SELECT 1 FROM agency_members am WHERE am.user_id = u.id) THEN 'Agency'
                   WHEN coalesce(uc.billing_exempt, false) THEN 'Billing-exempt'
                   WHEN public.has_pro_access(u.id) THEN 'Pro' ELSE 'Free' END,
      'billing_exempt', coalesce(uc.billing_exempt, false),
      'exempt_changed_at', ch.created_at,
      'exempt_changed_by', CASE WHEN ch.id IS NULL THEN NULL
                                ELSE coalesce((SELECT email FROM auth.users cu WHERE cu.id = ch.changed_by), ch.note, 'Curatr') END,
      'balance', coalesce(uc.credits_balance, 0),
      'spend_30d', (SELECT coalesce(sum(credits), 0) FROM usage_events e WHERE e.payer_id = u.id AND e.created_at >= now() - interval '30 days'),
      'mcp', EXISTS (SELECT 1 FROM mcp_entitlements m WHERE m.user_id = u.id),
      'agencies', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', a.name, 'role', am.role)), '[]'::jsonb)
                   FROM agency_members am JOIN agencies a ON a.id = am.agency_id WHERE am.user_id = u.id),
      'feeds', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug,
                   'is_public', t.is_public, 'is_active', t.is_active) ORDER BY t.name), '[]'::jsonb)
                FROM topics t WHERE t.created_by = u.id)
    ) AS row
    FROM auth.users u LEFT JOIN user_credits uc ON uc.user_id = u.id
    LEFT JOIN LATERAL (SELECT c.id, c.created_at, c.changed_by, c.note FROM billing_exempt_changes c
                       WHERE c.user_id = u.id ORDER BY c.created_at DESC LIMIT 1) ch ON true
    WHERE lower(u.email) LIKE '%' || q || '%'
       OR EXISTS (SELECT 1 FROM topics t WHERE t.created_by = u.id AND (lower(t.name) LIKE '%' || q || '%' OR lower(t.slug) LIKE '%' || q || '%'))
    LIMIT 25
  ) s;
  RETURN out;
END $function$;