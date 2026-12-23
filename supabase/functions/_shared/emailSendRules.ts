// Pure rules for reporting a feed's failed email send. No addresses, ever.

/** Reasons a feed gets no email that are normal, not failures. */
export const NORMAL_EMAIL_SKIPS = ['No subscribers', 'No email subscribers', 'Email disabled', 'Pro inactive', 'Weekly roundup email switched off'] as const;

export const EMAIL_FAILED_MESSAGE = 'Email send failed';

/** A plain reason with anything that looks like an email address removed. */
export function safeReason(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw ?? '');
  return (text.replace(/[^\s<>"',;:]+@[^\s<>"',;:]+/g, '[address]').replace(/\s+/g, ' ').trim() || 'Unknown reason').slice(0, 300);
}

/** The reason to report, or null when the outcome is normal. */
export function emailFailureReason(result: { success?: boolean; error?: unknown; emails_sent?: number; emails_failed?: number }): string | null {
  if (result.success) {
    const failed = result.emails_failed ?? 0;
    return failed > 0 && !(result.emails_sent ?? 0) ? `All ${failed} sends were refused` : null;
  }
  const reason = safeReason(result.error);
  return (NORMAL_EMAIL_SKIPS as readonly string[]).includes(reason) ? null : reason;
}

export interface EmailFailureLog {
  level: 'error';
  message: string;
  function_name: string;
  context: { topic_id: string; feed: string; notification_type: string; reason: string; segment?: string };
}

/** The system_logs row for a failed send, or null when nothing failed. */
export function emailFailureLog(
  feed: { id: string; name: string },
  type: string,
  result: Parameters<typeof emailFailureReason>[0],
  segment?: string,
): EmailFailureLog | null {
  const reason = emailFailureReason(result);
  if (!reason) return null;
  return {
    level: 'error',
    message: EMAIL_FAILED_MESSAGE,
    function_name: 'automated-roundup-notifier',
    context: { topic_id: feed.id, feed: feed.name, notification_type: type, reason, ...(segment ? { segment } : {}) },
  };
}

/** One plain line per failed send for the daily alert email. */
export function emailAlertLines(rows: { context?: Partial<EmailFailureLog['context']> | null }[]): string[] {
  return rows
    .filter((r) => r.context?.reason)
    .map((r) => `${r.context!.feed ?? 'A feed'}, ${r.context!.notification_type ?? 'email'} email${r.context!.segment ? ` (${r.context!.segment})` : ''}: ${safeReason(r.context!.reason)}`);
}

/** Split a list so no lookup address grows with the list. */
export function chunk<T>(items: T[], size = 50): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
