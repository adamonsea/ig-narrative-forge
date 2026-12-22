import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { InlineError, SaveIndicator, type SaveState } from '@/components/ui/editorial';
import { useAuth } from '@/hooks/useAuth';
import { getSocialTrials, setSocialTrial } from '@/lib/adminSocial.functions';
import type { SocialTrial } from '@/lib/adminSocial.server';
export function SocialTrialPanel() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const { isSuperAdmin } = useAuth();
  const read = useServerFn(getSocialTrials);
  const write = useServerFn(setSocialTrial);
  const client = useQueryClient();
  const key = ['admin-social-trials'];
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: key, enabled: open, queryFn: () => read() });
  const save = async (f: SocialTrial, enabled: boolean) => {
    setStates((s) => ({ ...s, [f.id]: 'saving' }));
    try {
      const saved = await write({ data: { topicId: f.id, enabled } });
      client.setQueryData<SocialTrial[]>(key, (rows) => rows?.map((row) => row.id === f.id ? { ...row, enabled: saved } : row));
      await client.invalidateQueries({ queryKey: ['topic-social', f.id] });
      await client.invalidateQueries({ queryKey: ['feed-shorts', f.id] });
      setStates((s) => ({ ...s, [f.id]: 'saved' }));
    } catch { setStates((s) => ({ ...s, [f.id]: 'not-saved' })); }
  };
  const rows = (data ?? []).filter((f) => `${f.name} ${f.owner}`.toLowerCase().includes(q.trim().toLowerCase()));
  return <Collapsible open={open} onOpenChange={setOpen} asChild><section>
    <CollapsibleTrigger className="flex min-h-11 w-full items-center justify-between gap-3 text-left"><span className="text-lg font-semibold">Bluesky & YouTube</span><ChevronDown className="h-5 w-5" aria-hidden /></CollapsibleTrigger>
    <CollapsibleContent><div className="space-y-4 pt-4" aria-busy={isLoading}>
      <Input aria-label="Filter trial feeds" placeholder="Feed or customer" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 max-w-md" />
      {isLoading ? <Skeleton className="h-32 rounded-xl" /> : isError ? <InlineError message="Couldn't load trial access." actionLabel="Retry" onAction={() => void refetch()} /> : rows.length === 0 ? <p className="text-base text-muted-foreground">No match.</p> : <ul className="divide-y rounded-xl border bg-card">{rows.map((f) => <li key={f.id} className="space-y-2 p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4"><label htmlFor={`trial-${f.id}`} className="min-w-0"><span className="block text-base font-medium">{f.name}</span><span className="block truncate text-sm text-muted-foreground">{f.owner}</span></label><div className="flex items-center gap-2"><SaveIndicator state={states[f.id] ?? null} /><Switch id={`trial-${f.id}`} aria-label={`Bluesky and YouTube for ${f.name}`} className="relative after:absolute after:-inset-y-3 after:inset-x-0" checked={f.enabled} disabled={!isSuperAdmin || states[f.id] === 'saving'} onCheckedChange={(on) => void save(f, on)} /></div></div>
        {states[f.id] === 'not-saved' && <InlineError message="Couldn't change access." actionLabel="Retry" onAction={() => void save(f, !f.enabled)} />}
      </li>)}</ul>}
    </div></CollapsibleContent>
  </section></Collapsible>;
}
