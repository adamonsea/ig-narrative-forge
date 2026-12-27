import type { SupabaseClient } from '@supabase/supabase-js';
import { paceFields, type Pace } from '../autopilotPace';

/**
 * The owner's own saves for refining a feed, shared by the app's screens and the
 * Studio connector so both do exactly the same thing. Always called with the
 * caller's own client, so the database's owner rules apply.
 */
const now = () => new Date().toISOString();

// Coverage ("What we look for")
export type CoveragePatch = { keywords?: string[] | undefined; negative_keywords?: string[] | undefined; coverage_setup_state?: Record<string, unknown> | undefined };

export function saveCoverage(db: SupabaseClient, topicId: string, patch: CoveragePatch) {
  return db.from('topics').update({ ...patch, updated_at: now() } as never).eq('id', topicId);
}
/** Waiting stories are re-checked against the new terms. */
export function recheckWaitingStories(db: SupabaseClient, topicId: string) {
  return db.rpc('rescore_articles_for_topic', { p_topic_id: topicId });
}

// Stories
/** Delete on the Desk: the Story pool item is discarded, so it isn't gathered again. */
export function discardPoolArticles(db: SupabaseClient, articleIds: string[], topicId?: string) {
  const query = db.from('topic_articles').update({ processing_status: 'discarded', updated_at: now() } as never).in('id', articleIds);
  return topicId ? query.eq('topic_id', topicId) : query;
}
/** "Remove from feed" on a live card: the story leaves the feed and does not go back to the Story pool. */
export function removeLiveStories(db: SupabaseClient, storyIds: string[]) {
  return db.from('stories').update({ status: 'archived', is_published: false, updated_at: now() } as never).in('id', storyIds);
}

// Autopilot
export function autopilotFields(on: boolean, opts: { pictures: boolean; frequencyHours: number }) {
  const next_run_at = new Date(Date.now() + opts.frequencyHours * 3600 * 1000).toISOString();
  return on
    ? { automation_mode: 'holiday', is_active: true, auto_simplify_enabled: true, auto_illustrate_enabled: opts.pictures, next_run_at }
    : { automation_mode: 'auto_gather', is_active: true, auto_simplify_enabled: false, auto_illustrate_enabled: false, next_run_at };
}
export async function saveAutopilot(db: SupabaseClient, topicId: string, on: boolean, opts: { pictures: boolean; frequencyHours: number }) {
  const [a, t] = await Promise.all([
    db.from('topic_automation_settings').update({ ...autopilotFields(on, opts), updated_at: now() } as never).eq('topic_id', topicId),
    // The story writer reads this flag to put finished stories live. Turning Autopilot on
    // makes sure it is set; turning it off leaves it as it was, so stories the owner
    // writes by hand keep behaving exactly as before.
    on
      ? db.from('topics').update({ auto_simplify_enabled: true, updated_at: now() } as never).eq('id', topicId)
      : Promise.resolve({ error: null }),
  ]);
  return { error: a.error ?? t.error ?? null };
}
export function savePace(db: SupabaseClient, topicId: string, pace: Pace) {
  const fields = Object.fromEntries(Object.entries({ ...paceFields(pace), updated_at: now() }).filter(([, v]) => v !== undefined));
  return db.from('topics').update(fields as never).eq('id', topicId);
}
/** Autopilot pictures: the setting and its matching "make pictures" flag move together. */
export function autopilotPictureFields(mode: string, on: boolean) {
  return { auto_illustrate_in_holiday: on, auto_illustrate_enabled: mode === 'auto_illustrate' || (mode === 'holiday' && on) };
}

// Archive
/** Back up, then archive. Nothing is deleted. */
export async function archiveFeed(db: SupabaseClient, topicId: string) {
  const { error: backupError } = await db.rpc('create_topic_backup', { p_topic_id: topicId, p_reason: 'manual_pre_archive' });
  if (backupError) throw backupError;
  const { error } = await db.from('topics').update({ deletion_protected: false, is_archived: true, archived_at: now() } as never).eq('id', topicId);
  if (error) throw error;
}
