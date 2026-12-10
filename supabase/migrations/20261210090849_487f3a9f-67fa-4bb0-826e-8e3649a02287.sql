-- 1. Adding a source: the source must be one the caller can already manage or a shared library source.
CREATE OR REPLACE FUNCTION public.add_source_to_topic(p_topic_id uuid, p_source_id uuid, p_source_config jsonb DEFAULT '{}'::jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_src_topic uuid; v_found boolean;
BEGIN
  IF NOT public.can_manage_topic(p_topic_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT true, cs.topic_id INTO v_found, v_src_topic FROM public.content_sources cs WHERE cs.id = p_source_id;
  IF v_found IS NOT TRUE THEN
    RAISE EXCEPTION 'Source not found';
  END IF;
  IF auth.uid() IS NOT NULL
     AND NOT public.has_role(auth.uid(), 'admin')
     AND NOT public.has_role(auth.uid(), 'superadmin')
     AND v_src_topic IS NOT NULL
     AND NOT public.can_manage_topic(v_src_topic)
     AND NOT EXISTS (
       SELECT 1 FROM public.topic_sources ts
       WHERE ts.source_id = p_source_id AND ts.topic_id <> v_src_topic AND public.can_manage_topic(ts.topic_id)
     ) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN public._impl_add_source_to_topic(p_topic_id, p_source_id, p_source_config);
END;
$function$;

-- 2. Event ranking is set by the system only; owners' direct edits keep the stored rank.
CREATE OR REPLACE FUNCTION public.protect_event_rank_position()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce(auth.role(), '') IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.rank_position := 0;
    ELSE
      NEW.rank_position := OLD.rank_position;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS protect_event_rank_position ON public.events;
CREATE TRIGGER protect_event_rank_position BEFORE INSERT OR UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.protect_event_rank_position();

-- 3. Vouchers: staff can view them; creating or changing vouchers goes only through the owner-checked admin service.
DROP POLICY IF EXISTS voucher_codes_superadmin_all ON public.voucher_codes;
CREATE POLICY voucher_codes_superadmin_read ON public.voucher_codes FOR SELECT TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'superadmin'::app_role));

-- 4. Credit reservations are released only by the system.
REVOKE EXECUTE ON FUNCTION public.release_credit_reservation(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_credit_reservation(uuid, text, text) TO service_role;