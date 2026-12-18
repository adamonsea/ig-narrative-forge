/**
 * Skip-unchanged rule for text-read pages (pure). A page whose cleaned text is the same as at
 * its last full read is not sent to the model again that London day; the first check of each
 * day always reads in full, so dates and "on now" runs roll on.
 */
export interface PriorRead { fingerprint: string | null; readAt: string | null }

const londonDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);

export async function pageFingerprint(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

/** True only when the page is unchanged and was already read in full earlier the same London day. */
export function canSkipRead(prior: PriorRead | null | undefined, fingerprint: string, now = new Date()): boolean {
  if (!prior?.fingerprint || !prior.readAt || prior.fingerprint !== fingerprint) return false;
  const readAt = new Date(prior.readAt);
  if (Number.isNaN(readAt.getTime()) || readAt.getTime() > now.getTime()) return false;
  return londonDay(readAt) === londonDay(now);
}
