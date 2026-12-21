import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { SourceStatus } from "@/lib/sourceStatus";
import { HEALTH_DOT, HEALTH_TEXT } from "./SourceCard";

/**
 * A source's one status: a small dot and a word or two. Tapping it opens one plain sentence and at most two actions.
 * A fine source renders nothing.
 */
export function SourceStatusButton({ status, name, onAlternative, onArchive, onAdjust }: {
  status: SourceStatus | null | undefined; name: string;
  onAlternative?: (() => void) | undefined; onArchive?: (() => void) | undefined; onAdjust?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [listed, setListed] = useState(false);
  if (!status) return null;
  const items = status.items ?? [];
  const act = (fn: () => void) => () => { setOpen(false); fn(); };
  const button = "min-h-11 text-base";
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setListed(false); }}>
      <PopoverTrigger asChild>
        <button type="button" onClick={(e) => e.stopPropagation()} aria-label={`${status.label}: ${name}`}
          className={cn("relative inline-flex items-center gap-2 rounded text-sm font-medium after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", HEALTH_TEXT[status.tone])}>
          <span className={cn("h-2 w-2 shrink-0 rounded-full", HEALTH_DOT[status.tone])} aria-hidden="true" />
          {status.label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={`${status.label}: ${name}`} className="w-80 max-w-[calc(100vw-2rem)] space-y-3" onClick={(e) => e.stopPropagation()}>
        <p className="text-base text-foreground">{status.sentence}</p>
        {listed && (
          <ul className="space-y-2">
            {items.map((i) => (
              <li key={i.url}>
                <a href={i.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 rounded text-sm text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{i.title}</a>
              </li>
            ))}
          </ul>
        )}
        {status.key === "cant_read" && (onAlternative || onArchive) && (
          <div className="flex flex-wrap gap-2">
            {onAlternative && <Button type="button" size="sm" variant="outline" className={button} onClick={act(onAlternative)}>Try an alternative</Button>}
            {onArchive && <Button type="button" size="sm" variant="ghost" className={button} onClick={act(onArchive)}>Archive</Button>}
          </div>
        )}
        {status.key === "off_topic" && ((items.length > 0 && !listed) || onAdjust) && (
          <div className="flex flex-wrap gap-2">
            {items.length > 0 && !listed && <Button type="button" size="sm" variant="outline" className={button} onClick={() => setListed(true)}>See them</Button>}
            {onAdjust && <Button type="button" size="sm" variant={items.length > 0 && !listed ? "ghost" : "outline"} className={button} onClick={act(onAdjust)}>Adjust topics</Button>}
          </div>
        )}
        {status.key === "low_value" && onArchive && (
          <Button type="button" size="sm" variant="outline" className={button} onClick={act(onArchive)}>Archive</Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
