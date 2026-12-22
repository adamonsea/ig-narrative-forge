import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineError } from "@/components/ui/editorial";
import { channelUrl, postingRate, type ChannelSuggestion } from "@/lib/socialSources";

export type SuggestionsView =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "done"; items: ChannelSuggestion[] };

/**
 * Suggested YouTube channels for a feed: a recent Short's cover, the channel, how often it posts and why it fits.
 * Display only; the caller supplies the list and the Add and Dismiss actions.
 */
export function ChannelSuggestions({ view, busyId, onAdd, onDismiss, onRetry }: {
  view: SuggestionsView; busyId?: string | null;
  onAdd: (s: ChannelSuggestion) => void; onDismiss: (s: ChannelSuggestion) => void; onRetry?: () => void;
}) {
  if (view.state === "loading") {
    return (
      <ul className="space-y-2" aria-busy="true" aria-label="Finding channels">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-center gap-3 rounded-xl bg-muted p-3">
            <Skeleton className="h-20 w-12 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-5 w-40 max-w-full" /><Skeleton className="h-4 w-56 max-w-full" /></div>
          </li>
        ))}
      </ul>
    );
  }
  if (view.state === "error") {
    return <InlineError message={view.message} {...(onRetry ? { actionLabel: "Try again", onAction: onRetry } : {})} />;
  }
  if (view.items.length === 0) return <p role="status" className="text-base text-muted-foreground">No suggestions right now.</p>;
  return (
    <ul className="space-y-2" aria-label="Suggested channels">
      {view.items.map((s) => (
        <li key={s.channelId} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-xl bg-muted p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
          {s.cover
            ? <img src={s.cover} alt="" loading="lazy" className="h-20 w-12 shrink-0 rounded-lg object-cover" />
            : <div className="h-20 w-12 shrink-0 rounded-lg bg-card" aria-hidden="true" />}
          <div className="min-w-0 space-y-1">
            <a href={channelUrl(s.channelId)} target="_blank" rel="noopener noreferrer" className="block truncate rounded text-base font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{s.name}</a>
            <p className="text-sm text-muted-foreground">{postingRate(s.shorts).replace(/^a/, "A")}</p>
            <p className="truncate text-sm text-muted-foreground">Matches: {s.matches.join(", ")}</p>
          </div>
          <div className="col-span-2 flex gap-2 sm:col-span-1">
            <Button type="button" variant="outline" className="min-h-11" disabled={busyId === s.channelId} aria-label={`Add ${s.name}`} onClick={() => onAdd(s)}>{busyId === s.channelId ? "Adding" : "Add"}</Button>
            <Button type="button" variant="ghost" className="min-h-11" disabled={busyId === s.channelId} aria-label={`Dismiss ${s.name}`} onClick={() => onDismiss(s)}>Dismiss</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
