CREATE OR REPLACE FUNCTION public.deduct_user_credits(p_user_id uuid, p_credits_amount integer, p_description text DEFAULT NULL::text, p_story_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE current_balance INTEGER; new_balance INTEGER; transaction_id UUID;
BEGIN
  -- System-only: edge functions with the service key. Signed-in users never call this directly.
  IF coalesce((SELECT auth.role()), 'service_role') <> 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized');
  END IF;
  IF p_credits_amount IS NULL OR p_credits_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Amount must be positive');
  END IF;
  SELECT credits_balance INTO current_balance FROM user_credits WHERE user_id = p_user_id FOR UPDATE;
  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User credits record not found');
  END IF;
  IF current_balance < p_credits_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient credits', 'current_balance', current_balance, 'required', p_credits_amount);
  END IF;
  new_balance := current_balance - p_credits_amount;
  UPDATE user_credits SET credits_balance = new_balance, total_credits_used = total_credits_used + p_credits_amount, updated_at = now() WHERE user_id = p_user_id;
  INSERT INTO credit_transactions (user_id, transaction_type, credits_amount, credits_balance_after, description, related_story_id)
  VALUES (p_user_id, 'usage', p_credits_amount, new_balance, p_description, p_story_id) RETURNING id INTO transaction_id;
  RETURN jsonb_build_object('success', true, 'transaction_id', transaction_id, 'credits_deducted', p_credits_amount, 'new_balance', new_balance);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.deduct_user_credits(uuid, integer, text, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_user_credits(uuid, integer, text, uuid) TO service_role;