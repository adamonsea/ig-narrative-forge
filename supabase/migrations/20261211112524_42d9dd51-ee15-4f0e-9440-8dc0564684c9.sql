ALTER TABLE public.voucher_redemptions ADD COLUMN IF NOT EXISTS stripe_session_id text;
CREATE UNIQUE INDEX IF NOT EXISTS voucher_redemptions_stripe_session_uidx ON public.voucher_redemptions (stripe_session_id) WHERE stripe_session_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.record_discount_voucher_use(p_promotion_code_id text, p_session_id text, p_user_id uuid, p_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_new uuid;
BEGIN
  SELECT id INTO v_id FROM voucher_codes WHERE stripe_promotion_code_id = p_promotion_code_id AND kind = 'discount';
  IF v_id IS NULL THEN RETURN jsonb_build_object('counted', false, 'reason', 'not_ours'); END IF;
  INSERT INTO voucher_redemptions(voucher_code_id, user_id, email, stripe_session_id)
    VALUES (v_id, p_user_id, p_email, p_session_id)
    ON CONFLICT (stripe_session_id) WHERE stripe_session_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_new;
  IF v_new IS NULL THEN RETURN jsonb_build_object('counted', false, 'reason', 'already'); END IF;
  UPDATE voucher_codes SET redeemed_count = redeemed_count + 1 WHERE id = v_id;
  RETURN jsonb_build_object('counted', true, 'voucher_code_id', v_id);
END $$;
REVOKE ALL ON FUNCTION public.record_discount_voucher_use(text,text,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_discount_voucher_use(text,text,uuid,text) TO service_role;