// Daily free-idea allowance for signed-out visitors, counted on the server.
export const FREE_IDEAS_PER_VISITOR = 3;
export const FREE_IDEAS_TOTAL = 300;
export const LIMIT_MESSAGE = "That's your 3 free ideas for today. Sign up to keep going.";

/** Hash of IP plus device ID, salted, so raw addresses are never stored. */
export async function visitorKey(ip: string, deviceId: string, salt: string): Promise<string> {
  const device = /^[A-Za-z0-9-]{8,64}$/.test(deviceId) ? deviceId : 'none';
  const bytes = new TextEncoder().encode(`${salt}|${ip}|${device}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Returns null when allowed, or the refusal body. Fails closed if counting fails. */
export async function claimFreeIdea(db: any, key: string): Promise<{ error: string; code: string } | null> {
  const { data, error } = await db.rpc('claim_feed_idea', {
    p_visitor: key,
    p_per_visitor: FREE_IDEAS_PER_VISITOR,
    p_total: FREE_IDEAS_TOTAL,
  });
  if (error) {
    console.error('feed-ideas limit check failed', error.message);
    return { error: 'No ideas just now. Try again.', code: 'limit_unavailable' };
  }
  if (data === 'ok') return null;
  if (data === 'total_limit') console.warn('feed-ideas daily signed-out total reached', FREE_IDEAS_TOTAL);
  return { error: LIMIT_MESSAGE, code: 'daily_limit' };
}
