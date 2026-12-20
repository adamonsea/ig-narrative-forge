/**
 * Skip-unchanged rule for text-read pages (pure). A page whose cleaned text is the same as at
 * its last full read is not sent to the model again that London day; the first check of each
 * day always reads in full, so dates and "on now" runs roll on.
 * Sources on the reference reader (the costly one) get that one full read a day and no more:
 * later scheduled checks that day are skipped even if the page changed.
 */
export interface PriorRead {
  fingerprint: string | null;
  readAt: string | null;
  /** One full read per London day, whatever the page does afterwards. */
  oncePerDay?: boolean;
}

const londonDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);

export async function pageFingerprint(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

/**
 * True only when the page was already read in full earlier the same London day and is unchanged
 * since, or, for a once-a-day source, whether or not it has changed.
 */
export function canSkipRead(prior: PriorRead | null | undefined, fingerprint: string, now = new Date()): boolean {
  if (!prior?.readAt) return false;
  if (!prior.oncePerDay && (!prior.fingerprint || prior.fingerprint !== fingerprint)) return false;
  const readAt = new Date(prior.readAt);
  if (Number.isNaN(readAt.getTime()) || readAt.getTime() > now.getTime()) return false;
  return londonDay(readAt) === londonDay(now);
}
