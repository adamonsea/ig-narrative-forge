import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { styleCardFor, type StyleCard } from '@/lib/styleCard';

export const feedStyleCardKey = (topicId: string | undefined) => ['feed-style-card', topicId] as const;

/** The style card a feed's pictures follow (its saved card, or one from its old style choice). */
export function useFeedStyleCard(topicId: string | undefined, fallbackStyle?: string | undefined): StyleCard {
  const { data } = useQuery({
    queryKey: feedStyleCardKey(topicId),
    enabled: Boolean(topicId),
    staleTime: 60_000,
    queryFn: async () => {
      const { data: row, error } = await supabase.from('topics').select('illustration_style, picture_style_card').eq('id', topicId!).single();
      if (error) throw error;
      return row;
    },
  });
  return styleCardFor(data ?? { illustration_style: fallbackStyle ?? null });
}
