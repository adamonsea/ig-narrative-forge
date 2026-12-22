import type { SupabaseClient } from '@supabase/supabase-js';
import { lookoutByDefault } from '@/lib/lookout';
import { stripTracking } from '@/lib/cleanUrl';
import { isYouTubeLink } from '@/lib/socialSources';
import { isBlueskyLink } from '@/lib/blueskySources';

/** One news-source save for onboarding, Sources and Studio; topic_id is always supplied. */
export async function createNewsSource(db: SupabaseClient, values: Record<string,unknown>, topicId: string) {
  // YouTube is never read as a website; channels are followed as social sources instead.
  if (isYouTubeLink(String(values['feed_url'] ?? ''))) throw new Error('YouTube links are added as channels.');
  if (isBlueskyLink(String(values['feed_url'] ?? ''))) throw new Error('Bluesky links are added as accounts.');
  // National sites are always saved as Lookout, so no add path can create one as an ordinary local source.
  const config = (values['scraping_config'] && typeof values['scraping_config'] === 'object' ? values['scraping_config'] : {}) as Record<string,unknown>;
  // Tracking codes never belong in a saved source link.
  const clean = typeof values['feed_url'] === 'string' ? {...values, feed_url: stripTracking(values['feed_url'])} : values;
  const row = lookoutByDefault(String(clean['feed_url'] ?? '')) ? {...clean, scraping_config: {...config, lookout: true}} : clean;
  const {data,error} = await db.from('content_sources').insert({...row,topic_id:topicId}).select('id').single();
  if(error) throw error;
  if(!data) throw new Error('The source could not be saved.');
  return String(data.id);
}
