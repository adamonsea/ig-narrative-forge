import { useCallback, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { invokeErrorBody, redeemOutcome, type RedeemOutcome } from '@/lib/voucherRedeem';

/** One redeem path for the /redeem link and the typed "Have a code?" field. */
export const useRedeemCode = () => {
  const [busy, setBusy] = useState(false);
  const redeem = useCallback(async (code: string): Promise<RedeemOutcome> => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('redeem-voucher', { body: { code } });
      return redeemOutcome(code, error ? await invokeErrorBody(error) : data);
    } finally {
      setBusy(false);
    }
  }, []);
  return { redeem, busy };
};
