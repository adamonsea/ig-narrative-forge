import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/editorial';
import { agoLabel } from '@/lib/gatherState';
import type { ManualGather } from '@/hooks/useManualGather';

/** Same quiet button and time line on source cards and their drawers. */
export function SourceGatherControl({ manual, sourceId, kind = 'news', name, lastGatheredAt, onGather, disabled = false, showTimes = true } : {
  manual: ManualGather; sourceId: string; kind?: 'news' | 'events'; name: string;
  lastGatheredAt: string | null; onGather: () => void; disabled?: boolean; showTimes?: boolean;
}) {
  const { view, status } = manual;
  const gathering = view.phase === 'gathering' && (!status?.source_id || (status.source_id === sourceId && status.source_kind === kind));
  return (
    <div className="min-w-0 space-y-2">
      <Button type="button" size="sm" variant="outline" className="min-h-11 text-base" onClick={onGather}
        disabled={disabled || !manual.canGather} aria-label={gathering ? `Gathering from ${name}` : `Gather from ${name} now`}>
        <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
        {gathering || manual.pending ? 'Gathering…' : 'Gather'}
      </Button>
      {showTimes && <SourceGatherTimes manual={manual} lastGatheredAt={lastGatheredAt} />}
      {showTimes && manual.error && <InlineError message={manual.error} actionLabel="Refresh" onAction={manual.refresh} />}
      {showTimes && !manual.error && status?.source_id === sourceId && status.source_kind === kind && view.result &&
        status.finished_at && manual.now - Date.parse(status.finished_at) < 10 * 60000 && (
          view.result.ok ? <p role="status" className="text-sm text-muted-foreground">{view.result.message}</p>
            : <InlineError message={view.result.message} actionLabel="Refresh" onAction={manual.refresh} />
        )}
    </div>
  );
}

export function SourceGatherTimes({ manual, lastGatheredAt }: { manual: ManualGather; lastGatheredAt: string | null }) {
  const last = lastGatheredAt ? Date.parse(lastGatheredAt) : NaN;
  const times = [Number.isFinite(last) ? `Gathered ${agoLabel(Math.max(0, manual.now - last))}` : 'Not gathered yet',
    manual.view.cooldownLine, manual.view.nextLine ?? 'Automatic gather off'].filter(Boolean).join(' · ');
  return <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">{manual.loaded ? times : 'Checking gather times…'}</p>;
}