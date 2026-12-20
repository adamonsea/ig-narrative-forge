import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const pictureReferenceSizeKey = ['picture-reference-size'] as const;
/** Same live boolean the drawing job reads; no private flag details exposed. */
export function usePictureReferenceSize() {
  return useQuery({
    queryKey: pictureReferenceSizeKey,
    staleTime: 0,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('smaller_picture_references');
      if (error) throw error;
      return data;
    },
  });
}
