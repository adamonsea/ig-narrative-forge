import type { SupabaseClient } from '@supabase/supabase-js';
import { lookoutByDefault } from '@/lib/lookout';

/** One news-source save for onboarding, Sources and Studio; topic_id is always supplied. */
export async function createNewsSource(db: SupabaseClient, values: Record<string,unknown>, topicId: string) {
  // National sites are always saved as Lookout, so no add path can create one as an ordinary local source.
  const config = (values['scraping_config'] && typeof values['scraping_config'] === 'object' ? values['scraping_config'] : {}) as Record<string,unknown>;
  const row = lookoutByDefault(String(values['feed_url'] ?? '')) ? {...values, scraping_config: {...config, lookout: true}} : values;
  const {data,error} = await db.from('content_sources').insert({...row,topic_id:topicId}).select('id').single();
  if(error) throw error;
  if(!data) throw new Error('The source could not be saved.');
  return String(data.id);
}
