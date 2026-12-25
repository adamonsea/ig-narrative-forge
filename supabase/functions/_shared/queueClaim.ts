/**
 * One run per writing job. queue-processor runs overlap (every minute, plus Autopilot and the scheduler),
 * so a job is taken with a conditional update and every later change applies only while that claim is held.
 * Checked by src/test/queueClaim.test.ts.
 */
export const QUEUE_TABLE = 'content_generation_queue';

// deno-lint-ignore no-explicit-any
export interface QueueDb { from(table: string): any }
export interface ClaimableJob { id: string; attempts: number; max_attempts: number }
/** Proof that this run took the job: its start time and attempt number are unique to the claim. */
export interface Claim { id: string; startedAt: string; attempts: number }

/** The filter for any change to a claimed job. A reset or a newer claim changes one of these, so the change misses. */
export function heldBy(claim: Claim): { id: string; status: 'processing'; started_at: string; attempts: number } {
  return { id: claim.id, status: 'processing', started_at: claim.startedAt, attempts: claim.attempts };
}

/** Take a pending job as it was read. Null when another run got there first (or the update failed). */
export async function claimJob(db: QueueDb, job: ClaimableJob, now: Date = new Date()): Promise<Claim | null> {
  const startedAt = now.toISOString();
  const { data, error } = await db.from(QUEUE_TABLE)
    .update({ status: 'processing', started_at: startedAt, attempts: job.attempts + 1 })
    .match({ id: job.id, status: 'pending', attempts: job.attempts })
    .select('id');
  if (error) { console.error(`Failed to claim job ${job.id}:`, error); return null; }
  return Array.isArray(data) && data.length > 0 ? { id: job.id, startedAt, attempts: job.attempts + 1 } : null;
}

/** The pause check comes first, so a paused job stays pending and untouched; then the claim. */
export async function takeJob(db: QueueDb, job: ClaimableJob, isPaused: () => Promise<boolean>, now: Date = new Date()): Promise<Claim | 'paused' | 'taken'> {
  if (await isPaused()) return 'paused';
  return (await claimJob(db, job, now)) ?? 'taken';
}

/** Change a job this run holds. False when the claim was lost, in which case nothing changed. */
export async function finishJob(db: QueueDb, claim: Claim, patch: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await db.from(QUEUE_TABLE).update(patch).match(heldBy(claim)).select('id');
  if (error) { console.error(`Failed to update job ${claim.id}:`, error); return false; }
  return Array.isArray(data) && data.length > 0;
}

/**
 * A write failed. `job` is the row as read before the claim, so the retry rule is the one it always was:
 * back to pending while its earlier attempts are under the limit, otherwise the job is removed ("returned").
 */
export async function failJob(db: QueueDb, claim: Claim, job: ClaimableJob, message: string, now: Date = new Date()): Promise<'retry' | 'returned' | 'lost'> {
  if (job.attempts < job.max_attempts) {
    const delayMs = Math.pow(2, job.attempts) * 60000;
    const kept = await finishJob(db, claim, {
      status: 'pending', error_message: message,
      result_data: { success: false, error: message, retry_scheduled_for: new Date(now.getTime() + delayMs).toISOString() },
    });
    return kept ? 'retry' : 'lost';
  }
  const { data, error } = await db.from(QUEUE_TABLE).delete().match(heldBy(claim)).select('id');
  if (error) { console.error(`Failed to remove job ${claim.id}:`, error); return 'lost'; }
  return Array.isArray(data) && data.length > 0 ? 'returned' : 'lost';
}
