CREATE OR REPLACE FUNCTION public.reverse_user_topup(p_user_id uuid, p_source_key text, p_credits integer, p_ref text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_grant public.credit_grants%ROWTYPE; v_take integer; v_balance integer;
BEGIN
  IF auth.uid() IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'error', 'Server authorization required'); END IF;
  IF p_user_id IS NULL OR p_credits <= 0 OR length(trim(coalesce(p_ref,''))) < 3 THEN RETURN jsonb_build_object('success', false, 'error', 'Invalid reversal'); END IF;
  IF EXISTS (SELECT 1 FROM public.credit_transactions WHERE idempotency_key = 'reverse:' || p_ref) THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true);
  END IF;
  SELECT * INTO v_grant FROM public.credit_grants WHERE user_id = p_user_id AND source_key = p_source_key FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Top-up not found'); END IF;
  v_take := least(p_credits, greatest(v_grant.remaining_amount, 0));
  UPDATE public.credit_grants SET remaining_amount = remaining_amount - v_take WHERE id = v_grant.id;
  UPDATE public.user_credits SET credits_balance = greatest(credits_balance - v_take, 0), updated_at = now()
    WHERE user_id = p_user_id RETURNING credits_balance INTO v_balance;
  INSERT INTO public.credit_transactions(user_id, transaction_type, credits_amount, credits_balance_after, description, metadata, idempotency_key, status, settled_at)
  VALUES (p_user_id, 'reversal', -v_take, coalesce(v_balance, 0), coalesce(p_note, 'Top-up reversed'),
    jsonb_build_object('grant_id', v_grant.id, 'requested', p_credits, 'shortfall', p_credits - v_take), 'reverse:' || p_ref, 'settled', now());
  RETURN jsonb_build_object('success', true, 'duplicate', false, 'reversed', v_take, 'shortfall', p_credits - v_take, 'new_balance', v_balance);
END $$;
REVOKE ALL ON FUNCTION public.reverse_user_topup(uuid, text, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_user_topup(uuid, text, integer, text, text) TO service_role;