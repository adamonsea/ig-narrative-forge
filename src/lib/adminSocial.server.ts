import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
export interface SocialTrial { id: string; name: string; owner: string; enabled: boolean }
/** Check the authenticated caller, never a role or user ID supplied in form data. */
export async function requireTrialAdmin(client: SupabaseClient<Database>, userId: string, write = false) {
  const { data, error } = await client.from('user_roles').select('role').eq('user_id', userId);
  if (error || !data?.some((r) => r.role === 'superadmin' || (!write && r.role === 'admin'))) throw new Error('Not allowed');
}
export async function readTrials(): Promise<SocialTrial[]> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.rpc('admin_social_trials');
  if (error) throw new Error('Could not load trials');
  return (data ?? []) as unknown as SocialTrial[];
}
export async function saveTrial(topicId: string, enabled: boolean): Promise<boolean> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.rpc('admin_set_social_trial', { p_topic_id: topicId, p_enabled: enabled });
  if (error) throw new Error('Could not save trial');
  return data;
}
