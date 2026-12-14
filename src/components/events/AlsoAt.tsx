import { eventMoreSources } from "@/lib/eventMoreSources";
import { cn } from "@/lib/utils";
import type { WhatsOnFeedEvent } from "@/lib/whatsOn";

/** "Also at Brighton Dome, What's On Brighton": every other source that listed this event, linked. */
export function AlsoAt({ event, className }: { event: WhatsOnFeedEvent; className?: string }) {
  const more = eventMoreSources(event, event.more_sources);
  if (more.length === 0) return null;
  return (
    <p className={cn("text-center text-sm text-muted-foreground", className)}>
      Also at{" "}
      {more.map((m, i) => (
        <span key={m.url}>
          {i > 0 && ", "}
          <a href={m.url} target="_blank" rel="noopener noreferrer" className="inline-block py-2 font-medium text-foreground underline underline-offset-4">
            {m.name}<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </span>
      ))}
    </p>
  );
}
