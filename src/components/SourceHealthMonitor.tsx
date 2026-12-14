import { useEffect, useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

type State = 'healthy' | 'quiet' | 'broken';
interface SourceRow {
  id: string; topic_id: string | null; source_name: string; canonical_domain: string | null; source_kind: string;
  status: string; broken_kind: string | null; reason_detail: string | null; checked_at: string;
}
interface FeedRow {
  topic_id: string; feed_name: string; is_customer: boolean; arrived_24h: number; arrived_7d: number;
  normal_24h: number; normal_7d: number; below_normal: boolean; last_published_at: string | null;
  sources_healthy: number; sources_quiet: number; sources_broken: number; checked_at: string;
}
interface RunRow { healthy: number; quiet: number; broken_site: number; broken_curatr: number; archived_sources: number; checked_at: string }
type Filter = 'all' | 'customers' | 'mine';

const DOT: Record<State, string> = { healthy: 'bg-pop', quiet: 'bg-attention', broken: 'bg-destructive' };
const fmt = (s: string | null) => (s ? new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Never');

export const SourceHealthMonitor = () => {
  const { toast } = useToast();
  const [feeds, setFeeds] = useState<FeedRow[]>([]);
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [run, setRun] = useState<RunRow | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const db = supabase as unknown as { from: (t: string) => any };
    const [f, s, r] = await Promise.all([
      db.from('feed_temperature').select('*'),
      supabase.from('source_health_checks').select('*').neq('status', 'healthy'),
      db.from('source_health_runs').select('*').order('checked_at', { ascending: false }).limit(1),
    ]);
    if (f.error || s.error) toast({ title: 'Could not load source health', variant: 'destructive' });
    const feedRows = ((f.data as FeedRow[]) || []).sort((a, b) => Number(b.is_customer) - Number(a.is_customer) || a.feed_name.localeCompare(b.feed_name));
    const lastRun = (r.data as RunRow[] | null)?.[0] ?? null;
    const liveIds = new Set(feedRows.map((x) => x.topic_id));
    // Only sources judged in the latest run on a live feed
    const runAt = lastRun ? Date.parse(lastRun.checked_at) - 60_000 : 0;
    setSources(((s.data as unknown as SourceRow[]) || []).filter((x) => x.topic_id && liveIds.has(x.topic_id) && Date.parse(x.checked_at) >= runAt));
    setFeeds(feedRows); setRun(lastRun); setLoading(false);
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const runCheck = async () => {
    setRunning(true);
    const { error } = await supabase.functions.invoke('source-health-monitor', { body: { sendEmail: false } });
    if (error) toast({ title: 'Check failed', variant: 'destructive' });
    await load();
    setRunning(false);
  };

  const shownFeeds = feeds.filter((f) => filter === 'all' || (filter === 'customers' ? f.is_customer : !f.is_customer));
  const shownIds = new Set(shownFeeds.map((f) => f.topic_id));
  const feedName = new Map(feeds.map((f) => [f.topic_id, f.feed_name]));
  const shownSources = sources.filter((s) => s.topic_id && shownIds.has(s.topic_id))
    .sort((a, b) => (a.status === b.status ? (a.broken_kind ?? '').localeCompare(b.broken_kind ?? '') : a.status === 'broken' ? -1 : 1));
  const customersNeeding = feeds.filter((f) => f.is_customer && (f.below_normal || f.sources_broken > 0)).length;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
        <div className="min-w-0">
          <CardTitle className="text-lg">Source health</CardTitle>
          {run && (
            <p className="text-sm text-muted-foreground mt-1">
              {customersNeeding ? `${customersNeeding} customer feed${customersNeeding === 1 ? '' : 's'} need attention` : 'Customer feeds: all healthy'} · checked {fmt(run.checked_at)}
            </p>
          )}
        </div>
        <Button onClick={runCheck} disabled={running} variant="outline" aria-label="Run check">
          <RefreshCw className={`w-4 h-4 mr-2 ${running ? 'animate-spin' : ''}`} />Check
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        {loading ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}</div>
        ) : (
          <>
            {run && (
              <p className="text-sm">
                {run.healthy} healthy · {run.quiet} quiet · {run.broken_site + run.broken_curatr} broken ({run.broken_site} site, {run.broken_curatr} ours to check) · {run.archived_sources} not checked on archived feeds
              </p>
            )}
            <div className="flex gap-2" role="tablist" aria-label="Feeds">
              {(['all', 'customers', 'mine'] as Filter[]).map((f) => (
                <Button key={f} size="sm" role="tab" aria-selected={filter === f} variant={filter === f ? 'secondary' : 'ghost'} onClick={() => setFilter(f)}>
                  {f === 'all' ? 'All' : f === 'customers' ? 'Customers' : 'Mine'}
                </Button>
              ))}
            </div>

            <section className="space-y-2">
              <h3 className="text-base font-semibold">Feed temperature</h3>
              {shownFeeds.length === 0 ? <p className="text-sm text-muted-foreground">No live feeds.</p> : shownFeeds.map((f) => (
                <div key={f.topic_id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-lg border p-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{f.feed_name}{f.below_normal && <span className="ml-2 text-attention-foreground">Below normal</span>}</p>
                    <p className="text-muted-foreground">
                      {f.arrived_24h} in 24h · {f.arrived_7d} in 7 days (normal {f.normal_7d}) · last published {fmt(f.last_published_at)}
                    </p>
                  </div>
                  <p className="shrink-0 text-muted-foreground whitespace-nowrap">{f.sources_healthy} · {f.sources_quiet} · {f.sources_broken}</p>
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <h3 className="text-base font-semibold">Needs a look</h3>
              {shownSources.length === 0 ? <p className="text-sm text-muted-foreground">All sources healthy.</p> : shownSources.map((s) => (
                <div key={s.id} className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[(s.status as State)] ?? 'bg-muted'}`} aria-hidden />
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {s.source_name}
                      <span className="ml-2 font-normal text-muted-foreground">
                        {s.status === 'broken' ? (s.broken_kind === 'curatr' ? 'Ours to check' : 'Site problem') : 'Quiet'} · {feedName.get(s.topic_id!)}{s.source_kind === 'events' ? ' · events' : ''}
                      </span>
                    </p>
                    {s.reason_detail && <p className="text-muted-foreground break-words">{s.reason_detail}</p>}
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
};
