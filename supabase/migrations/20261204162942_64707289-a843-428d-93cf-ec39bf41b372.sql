CREATE OR REPLACE FUNCTION public.admin_customer_directory(p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
    WHERE lower(u.email) LIKE '%' || q || '%'
       OR EXISTS (SELECT 1 FROM topics t WHERE t.created_by = u.id AND (lower(t.name) LIKE '%' || q || '%' OR lower(t.slug) LIKE '%' || q || '%'))
    LIMIT 25
  ) s;
  RETURN out;
END $$;

CREATE OR REPLACE FUNCTION public.admin_archive_rows(p_table text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE out jsonb;
BEGIN
  IF NOT public.has_role((select auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_table NOT IN ('waitlist', 'waitlist_responses', 'image_bench_results', 'ab_test_events') THEN
    RAISE EXCEPTION 'Unknown archive';
  END IF;
  EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), ''[]''::jsonb) FROM public.%I x', p_table) INTO out;
  RETURN out;
END $$;

REVOKE EXECUTE ON FUNCTION public.admin_customer_directory(text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.admin_archive_rows(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_customer_directory(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_archive_rows(text) TO authenticated, service_role;