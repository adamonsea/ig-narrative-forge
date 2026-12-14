import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InlineError } from "@/components/ui/editorial";
import { countdown, eventTime } from "@/lib/whatsOn";
import { useDecideEventDuplicate, useEventDuplicateChecks, type EventDuplicateCheck } from "@/hooks/useEventDuplicates";

function Side({ title, time, place, source }: { title: string; time: string | null; place: string | null; source: string | null }) {
  return (
    <span className="block min-w-0">
      <span className="block truncate text-base font-semibold">{title}</span>
      <span className="block truncate text-sm text-muted-foreground">{[eventTime(time), place, source].filter(Boolean).join(" · ")}</span>
    </span>
  );
}

/** Events from two sources that look alike, pinned in amber: Same event (one card, both credited) or Different (never asked again). */
export function DuplicateChecks({ topicId, today }: { topicId: string; today: string }) {
  const { data: checks = [] } = useEventDuplicateChecks(topicId);
  const decide = useDecideEventDuplicate(topicId);
  if (checks.length === 0) return null;
  const shown = checks.slice(0, 3);
  const act = (check: EventDuplicateCheck, decision: "same" | "different") => decide.mutate({ check, decision });
  return (
    <section aria-labelledby="events-duplicates" className="space-y-2 rounded-xl border border-attention/50 bg-attention-soft p-3">
      <h4 id="events-duplicates" className="flex items-center gap-2 text-base font-semibold text-attention-foreground">
        <Copy className="h-4 w-4" aria-hidden="true" />
        {checks.length === 1 ? "1 possible duplicate" : `${checks.length} possible duplicates`}
      </h4>
      <ul className="space-y-2">
        {shown.map((c) => (
          <li key={`${c.event_id}-${c.other_event_id}`} className="space-y-3 rounded-lg border border-border bg-background p-3">
            <p className="text-sm text-muted-foreground">{countdown(c.start_date, today)}</p>
            <Side title={c.title} time={c.start_time} place={c.location} source={c.source_name} />
            <Side title={c.other_title} time={c.other_start_time} place={c.other_location} source={c.other_source_name} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => act(c, "same")}>Same event</Button>
              <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => act(c, "different")}>Different</Button>
            </div>
          </li>
        ))}
      </ul>
      {decide.isError && <InlineError message="Couldn't save that. Try again." actionLabel="Try again" onAction={() => decide.variables && decide.mutate(decide.variables)} />}
    </section>
  );
}
