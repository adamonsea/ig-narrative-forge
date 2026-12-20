import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { pictureReferenceSizeKey } from '@/hooks/usePictureReferenceSize';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { InlineError, SaveIndicator } from '@/components/ui/editorial';
import { rateCard } from '@/lib/rateCard';

export function PictureReferenceSetting() {
  const { isSuperAdmin } = useAuth();
  return isSuperAdmin ? <PictureReferenceControl /> : null;
}

function PictureReferenceControl() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-picture-references'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_picture_references');
      if (error) throw error;
      return data as unknown as { enabled: boolean; changed_by: string | null; changed_at: string | null };
    },
  });
  const save = useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase.rpc('set_smaller_picture_references', { p_on: on });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-picture-references'] }),
        qc.invalidateQueries({ queryKey: pictureReferenceSizeKey }),
      ]);
    },
  });
  if (query.isPending) return <Skeleton className="h-24 w-full" />;
  if (query.isError || !query.data) return <InlineError message="Picture setting didn't load." actionLabel="Retry" onAction={() => void query.refetch()} />;
  const setting = query.data;
  const prices = rateCard(setting.enabled).filter((r) => r.key === 'picture.standard.refs' || r.key === 'picture.premium.refs');
  return (
    <section aria-labelledby="reference-setting-heading" className="space-y-4 rounded-xl border p-6">
      <h2 id="reference-setting-heading" className="text-2xl font-semibold">Picture references</h2>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="smaller-picture-references" className="text-base">Smaller reference pictures (768px)</label>
        <div className="flex shrink-0 items-center gap-3">
          <SaveIndicator state={save.isPending ? 'saving' : save.isSuccess ? 'saved' : null} />
          <Switch id="smaller-picture-references" checked={setting.enabled} disabled={save.isPending} onCheckedChange={(on) => save.mutate(on)} className="min-h-11 min-w-11" />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{setting.enabled ? '768px' : 'Full size'} for the next picture. No deployment needed.</p>
      <p className="text-sm text-muted-foreground">{setting.changed_at ? `Changed by ${setting.changed_by ?? 'Unknown'} on ${new Date(setting.changed_at).toLocaleString('en-GB')}` : 'Accepted default. Not changed yet.'}</p>
      <p className="text-sm">With examples: {prices.map((p) => `${p.key.includes('standard') ? 'Standard' : 'Premium'} ${p.credits} credits`).join(' · ')}</p>
      {save.isError && <InlineError message="Couldn't save the picture setting." actionLabel="Retry" onAction={() => save.mutate(!setting.enabled)} />}
    </section>
  );
}
