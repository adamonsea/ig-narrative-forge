import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export interface EventSourceCount {
  name: string;
  count: number;
}

/** Tick which events sources an embed shows; unticked ones are left out via data-hide-event-sources. */
export function EventSourcePicker({
  sources,
  hidden,
  onChange,
}: {
  sources: EventSourceCount[];
  hidden: string[];
  onChange: (hidden: string[]) => void;
}) {
  if (sources.length < 2) return null;
  const toggle = (name: string) =>
    onChange(hidden.includes(name) ? hidden.filter(n => n !== name) : [...hidden, name]);
  return (
    <div className="space-y-3">
      <Label>Event sources</Label>
      <div className="space-y-2 max-h-64 overflow-y-auto rounded-md border p-3">
        {sources.map(source => (
          <label key={source.name} className="flex min-w-0 items-center gap-2 text-sm cursor-pointer">
            <Checkbox
              checked={!hidden.includes(source.name)}
              onCheckedChange={() => toggle(source.name)}
              aria-label={`Show events from ${source.name}`}
            />
            <span className="break-all">{source.name}</span>
            <span className="text-sm text-muted-foreground">({source.count})</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** Embed attribute value for the hidden list (only names still offered). */
export function hiddenEventSourcesParam(sources: EventSourceCount[], hidden: string[]): string {
  const offered = new Set(sources.map(s => s.name));
  return hidden.filter(n => offered.has(n)).join(",");
}
