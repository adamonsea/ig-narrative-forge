// Shared voucher-code helpers for the /redeem link, the "Have a code?" field and the admin panel.
export const REDEEM_BASE = 'https://curatr.pro/redeem';
const PENDING_KEY = 'curatr_pending_voucher';

export const normaliseCode = (raw: string | null | undefined): string | null => {
  const code = String(raw ?? '').trim().toUpperCase();
  return /^[A-Z0-9_-]{3,32}$/.test(code) ? code : null;
};

export const redeemLink = (code: string) => `${REDEEM_BASE}?code=${encodeURIComponent(code.toUpperCase())}`;

/** Keeps a code through sign-up, including email confirmation in another tab. */
export const savePendingCode = (code: string) => {
  try { localStorage.setItem(PENDING_KEY, code); } catch { /* private mode */ }
};
export const takePendingCode = (): string | null => {
  try {
    const code = normaliseCode(localStorage.getItem(PENDING_KEY));
    localStorage.removeItem(PENDING_KEY);
    return code;
  } catch {
    return null;
  }
};
export const peekPendingCode = (): string | null => {
  try { return normaliseCode(localStorage.getItem(PENDING_KEY)); } catch { return null; }
};

export type RedeemOutcome =
  | { kind: 'free_access'; message: string }
  | { kind: 'discount'; code: string }
  | { kind: 'error'; message: string };

/** Interprets the redeem-voucher reply; every failure gets one plain sentence. */
export const redeemOutcome = (code: string, data: any): RedeemOutcome => {
  if (data?.applied && data?.kind === 'free_access') return { kind: 'free_access', message: data.message || 'Pro unlocked.' };
  if (data?.kind === 'discount') return { kind: 'discount', code };
  return { kind: 'error', message: data?.error || 'That code could not be checked. Try again.' };
};

/** Reads the error body a non-2xx functions.invoke reply carries. */
export const invokeErrorBody = async (error: any) => {
  const ctx = error?.context;
  try { return ctx?.json ? await ctx.json() : null; } catch { return null; }
};
