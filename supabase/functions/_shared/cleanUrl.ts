/** Tracking codes that say where a click came from, never which page it is. Removed from source links when saved. */
const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|li_fat_id|mc_cid|mc_eid|igshid|mkt_tok|_hsenc|_hsmi|__hssc|__hstc|__hsfp|hsctatracking|_ga|_gl|oly_enc_id|oly_anon_id|vero_id|s_cid|ref_src)$/i;

/** The same link without tracking codes; every other part (path, real query, #) is kept. Unreadable input comes back trimmed. */
export function stripTracking(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed.includes('?')) return trimmed;
  try {
    const u = new URL(trimmed);
    const keys = [...new Set([...u.searchParams.keys()])].filter((k) => TRACKING.test(k));
    if (keys.length === 0) return trimmed;
    for (const k of keys) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return trimmed;
  }
}
