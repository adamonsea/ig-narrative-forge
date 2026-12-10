/** Stripe return links only ever go back to Curatr's own sites; anything else falls back to the main site. */
const ALLOWED = [/^https:\/\/(www\.)?curatr\.pro$/, /^https:\/\/[a-z0-9-]+\.lovable\.app$/, /^https:\/\/[a-z0-9-]+\.lovableproject\.com$/, /^http:\/\/localhost:\d+$/];

export function safeReturnOrigin(candidate: unknown, fallback = 'https://curatr.pro'): string {
  if (typeof candidate !== 'string' || !candidate) return fallback;
  let origin: string;
  try { origin = new URL(candidate).origin; } catch { return fallback; }
  return ALLOWED.some((re) => re.test(origin)) ? origin : fallback;
}
