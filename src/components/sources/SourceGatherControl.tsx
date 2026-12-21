import { useState } from 'react';
import { Info, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { InlineError } from '@/components/ui/editorial';
import { agoLabel } from '@/lib/gatherState';
import { valueLine, type SourceValueFigures } from '@/lib/sourceValue';
import type { ManualGather } from '@/hooks/useManualGather';

/** Timing stays on demand; the feed's existing queue rules stay unchanged. */
export function SourceGatherControl({ manual, sourceId, kind = 'news', name, lastGatheredAt, onGather, disabled = false, showTimes = true } : {
  manual: ManualGather; sourceId: string; kind?: 'news' | 'events'; name: string;
  lastGatheredAt: string | null; onGather: () => void; disabled?: boolean; showTimes?: boolean;
}) {
  const { view, status } = manual;
  const gathering = view.phase === 'gathering' && (!status?.source_id || (status.source_id === sourceId && status.source_kind === kind));
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center gap-1">
      <Button type="button" size="sm" variant="outline" className="min-h-11 text-base" onClick={onGather}
        disabled={disabled || !manual.canGather} aria-label={gathering ? `Gathering from ${name}` : `Gather from ${name} now`}>
        <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
        {gathering || manual.pending ? 'Gathering…' : 'Gather'}
      </Button>
      <SourceGatherTimes manual={manual} lastGatheredAt={lastGatheredAt} label={`Gather information for ${name}`} rhythm={manual.rhythmFor?.(kind, sourceId) ?? null}
        value={manual.sourceValues?.find((v) => v.kind === kind && v.source_id === sourceId) ?? null} />
      </div>
      {showTimes && manual.error && <InlineError message={manual.error} actionLabel="Refresh" onAction={manual.refresh} />}
      {showTimes && !manual.error && status?.source_id === sourceId && status.source_kind === kind && view.result &&
        status.finished_at && manual.now - Date.parse(status.finished_at) < 10 * 60000 && (
          !view.result.ok && <InlineError message={view.result.message} actionLabel="Refresh" onAction={manual.refresh} />
        )}
    </div>
  );
}

export function SourceGatherTimes({ manual, lastGatheredAt, label = 'Gather information', rhythm = null, value = null }: { manual: ManualGather; lastGatheredAt: string | null; label?: string; rhythm?: string | null; value?: SourceValueFigures | null }) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const last = lastGatheredAt ? Date.parse(lastGatheredAt) : NaN;
  const details = <div className="space-y-2 text-sm tabular-nums">
    {!manual.loaded ? <p>Checking gather times…</p> : <>
      {manual.view.phase === 'gathering' && <p>Gathering. Stories will arrive in the Story pool.</p>}
      <p>{Number.isFinite(last) ? `Gathered ${agoLabel(Math.max(0, manual.now - last))}` : 'Not gathered yet'}</p>
      {rhythm && <p>{rhythm}</p>}
      {value && <p>{valueLine(value)}</p>}
      {manual.view.cooldownLine && <p>{manual.view.cooldownLine}</p>}
      <p>{manual.view.nextLine ?? 'Automatic gather off'}</p>
    </>}
  </div>;
  return <TooltipProvider><Popover open={open} onOpenChange={setOpen}>
    <Tooltip open={!open && hovered} onOpenChange={setHovered}>
      <TooltipTrigger asChild><PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" aria-label={label}>
          <Info className="h-4 w-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger></TooltipTrigger>
      <TooltipContent>{details}</TooltipContent>
    </Tooltip>
    <PopoverContent aria-label={label}>{details}</PopoverContent>
  </Popover></TooltipProvider>;
}