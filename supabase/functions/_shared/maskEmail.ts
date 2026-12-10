/** Log-safe form of an email address: first letter and domain only (a***@example.com). */
export function maskEmail(email: unknown): string {
  if (typeof email !== 'string' || !email.includes('@')) return 'unknown';
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}
