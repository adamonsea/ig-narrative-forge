import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { gatherView, MANUAL_GATHER_COOLDOWN_MIN, type GatherStatus } from '@/lib/gatherState';
import { rhythmLine } from '@/lib/sourceRhythm';
import type { SourceValue } from '@/lib/sourceValue';

type SourceCheck = SourceValue;

/** All normal manual requests share the feed's server-enforced queue and clock. */
export function useManualGather(topicId: string | undefined, onFinished?: () => void) {
  const [status, setStatus] = useState<GatherStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(0);
  const lastStatus = useRef<GatherStatus | null>(null);
  const finished = useRef(onFinished);
  finished.current = onFinished;
  const requesting = useRef(false);
  const [checks, setChecks] = useState<SourceCheck[]>([]);
  // What each source kept and cost, and how often a quiet one is read. A failed load simply shows no line.
  const loadChecks = useCallback(async () => {
    if (!topicId) return;
    const { data } = await supabase.rpc('get_topic_source_value' as any, { p_topic_id: topicId });
    if (Array.isArray(data)) setChecks((data as unknown as SourceCheck[]).map((r) => ({ ...r, kept: Number(r.kept) || 0, credits: Number(r.credits) || 0 })));
  }, [topicId]);
  useEffect(() => { setChecks([]); void loadChecks(); }, [loadChecks]);
  const refresh = useCallback(async () => {
    if (!topicId) return;
    const { data, error: failure } = await supabase.rpc('get_gather_status' as any, { p_topic_id: topicId });
    if (failure || !data) {
      setError("Gather times couldn't refresh. Try Refresh.");
      return;
    }
    const next = data as unknown as GatherStatus;
    const prev = lastStatus.current;
    lastStatus.current = next;
    setStatus(next);
    setNow(Date.now());
    setLoaded(true);
    setError(null);
    if ((next.status === 'done' || next.status === 'failed') &&
        (prev?.status !== next.status || prev.requested_at !== next.requested_at)) { finished.current?.(); void loadChecks(); }
  }, [topicId, loadChecks]);
  const gathering = status?.status === 'queued' || status?.status === 'running';
  useEffect(() => {
    lastStatus.current = null;
    setStatus(null);
    setLoaded(false);
    setError(null);
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!topicId) return;
    const id = window.setInterval(() => { setNow(Date.now()); void refresh(); }, gathering ? 5000 : 30_000);
    return () => window.clearInterval(id);
  }, [topicId, gathering, refresh]);

  const request = async (sourceId?: string, kind: 'news' | 'events' = 'news'): Promise<boolean> => {
    if (!topicId || requesting.current || !loaded || !gatherView(lastStatus.current, Date.now()).canGather) return false;
    requesting.current = true;
    setPending(true);
    setError(null);
    try {
      const { data, error: failure } = sourceId
        ? await supabase.rpc('request_manual_source_gather' as any, { p_topic_id: topicId, p_source_id: sourceId, p_source_kind: kind })
        : await supabase.rpc('request_manual_gather' as any, { p_topic_id: topicId });
      const reply = data as { ok?: boolean; reason?: string; cooldown_until?: string } | null;
      if (failure || !reply?.ok) {
        await refresh();
        if (reply?.reason !== 'cooldown' && reply?.reason !== 'gathering') setError("Gather couldn't start. Refresh and try again.");
        return false;
      }
      const queued: GatherStatus = {
        ...(lastStatus.current ?? { last_gathered_at: null, next_auto_at: null, now: '' }),
        source_id: sourceId ?? null, source_kind: kind, status: 'queued', requested_at: new Date().toISOString(),
        finished_at: null, stories_found: null,
        cooldown_until: reply.cooldown_until ?? new Date(Date.now() + MANUAL_GATHER_COOLDOWN_MIN * 60000).toISOString(),
      };
      lastStatus.current = queued;
      setStatus(queued);
      setNow(Date.now());
      // Request is durably queued already. A lost trigger is picked up by the scheduled sweep.
      void supabase.functions.invoke('universal-topic-automation', { body: { topicIds: [topicId], manual: true } })
        .catch(e => console.error('Manual Gather trigger failed', e))
        .finally(() => { void refresh(); });
      return true;
    } catch (e) {
      console.error('Manual Gather request failed', e);
      setError("Gather couldn't start. Refresh and try again.");
      return false;
    } finally {
      requesting.current = false;
      setPending(false);
    }
  };
  const view = gatherView(status, now);
  /** "Checked weekly: nothing new since 2 Dec" for a source read less often, else null. */
  const rhythmFor = (kind: 'news' | 'events', sourceId: string): string | null => {
    const c = checks.find((x) => x.kind === kind && x.source_id === sourceId);
    return c ? rhythmLine(c.quiet_reads, c.last_new_at, now || Date.now(), { listing: c.listing }) : null;
  };
  return { status, view, error, refresh, request, now, pending, loaded, canGather: loaded && !pending && view.canGather, rhythmFor, sourceValues: checks, reloadValues: loadChecks };
}

type Model = ReturnType<typeof useManualGather>;
export type ManualGather = Omit<Model, 'rhythmFor' | 'sourceValues' | 'reloadValues'> & Partial<Pick<Model, 'rhythmFor' | 'sourceValues' | 'reloadValues'>>;