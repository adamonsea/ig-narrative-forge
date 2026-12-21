import { cn } from "@/lib/utils";
import type { CheckLine } from "@/lib/sourceCheck";

/** A new source's first check: one quiet line on its row, red only when the site can't be read. */
export function SourceCheckLine({ line }: { line: CheckLine }) {
  return (
    <p role="status" className={cn("mt-1 text-sm", line.state === 'unreadable' ? "text-destructive-ink" : "text-muted-foreground")}>
      {line.text}{line.reason ? `. ${line.reason}` : ''}
    </p>
  );
}
