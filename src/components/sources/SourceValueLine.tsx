import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LOW_VALUE_TIP, valueLine, type SourceValueFigures } from "@/lib/sourceValue";

/** One quiet line of what a source kept and cost; a low-value source also gets its mark and two ways out. */
export function SourceValueLine({ value, low = false, name, onArchive, onRemove }: {
  value: SourceValueFigures; low?: boolean; name: string; onArchive?: () => void; onRemove?: () => void;
}) {
  return (
    <div className="mt-1" onClick={(e) => e.stopPropagation()}>
      <p className="text-sm tabular-nums text-muted-foreground">{valueLine(value)}</p>
      {low && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="cursor-default rounded text-sm font-medium text-attention-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Low value<span className="sr-only">. {LOW_VALUE_TIP}</span>
              </span>
            </TooltipTrigger>
            <TooltipContent>{LOW_VALUE_TIP}</TooltipContent>
          </Tooltip>
          {onArchive && <Button type="button" size="sm" variant="outline" className="min-h-11 text-base" aria-label={`Archive ${name}`} onClick={onArchive}>Archive</Button>}
          {onRemove && <Button type="button" size="sm" variant="ghost" className="min-h-11 text-base text-muted-foreground hover:text-destructive" aria-label={`Remove ${name}`} onClick={onRemove}>Remove</Button>}
        </div>
      )}
    </div>
  );
}
