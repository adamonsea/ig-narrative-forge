import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineError } from "@/components/ui/editorial";
import { supabase } from "@/integrations/supabase/client";
import { creditsLabel, isLowValue, medianCostPerKept, valueLine } from "@/lib/sourceValue";

export interface AdminSource {
  id: string; kind: "news" | "events"; name: string | null; url: string | null; active: boolean;
  last_run_at: string | null; last_stored: number | null; last_method: string | null; last_error: string | null;
  stored_7d: number | null; runs_7d: number | null; health: string | null; health_reason: string | null;
  kept_30d?: number | null; credits_30d?: number | null; deepseek_30d?: number | null;
}
export interface AdminFeedSources { topic_id: string; name: string; slug: string; owner: string; sources: AdminSource[] }

const when = (v: string) => new Date(v).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** A source worth opening first: switched on, and broken, erroring or gathering nothing all week. */
export function needsLook(s: AdminSource): boolean {
  if (!s.active) return false;
  if (s.health === "broken" || !!s.last_error) return true;
  return s.kind === "news" && (s.runs_7d ?? 0) > 0 && (s.stored_7d ?? 0) === 0;
}

export function matchesFeed(f: AdminFeedSources, term: string): boolean {
  const t = term.trim().toLowerCase();
  if (!t) return true;
  return [f.name, f.owner, ...f.sources.flatMap((s) => [s.name ?? "", s.url ?? ""])].some((v) => v.toLowerCase().includes(t));
}

function status(s: AdminSource): { text: string; tone: string } {
  if (!s.active) return { text: "Off", tone: "text-muted-foreground" };
  if (needsLook(s)) return { text: s.health === "broken" ? "Broken" : s.last_error ? "Error" : "Nothing in 7 days", tone: "text-destructive-ink" };
  if (s.health === "quiet") return { text: "Quiet", tone: "text-muted-foreground" };
  return { text: "Healthy", tone: "text-pop" };
}

const figures = (s: AdminSource) => ({ kept: Number(s.kept_30d) || 0, credits: Number(s.credits_30d) || 0, deepseek_calls: s.deepseek_30d ?? 0 });
export const feedCredits = (f: AdminFeedSources) => f.sources.reduce((n, s) => n + figures(s).credits, 0);

/** Feeds, and the sources inside each, dearest first. */
export function byCredits(feeds: AdminFeedSources[]): AdminFeedSources[] {
  return [...feeds].sort((a, b) => feedCredits(b) - feedCredits(a))
    .map((f) => ({ ...f, sources: [...f.sources].sort((a, b) => figures(b).credits - figures(a).credits) }));
}

function SourceRow({ s, low }: { s: AdminSource; low: boolean }) {
  const st = status(s);
  const v = figures(s);
  const meta = [
    s.kind === "news" ? "News" : "Events",
    s.last_method,
    s.last_run_at ? `last ${when(s.last_run_at)}, ${s.last_stored ?? 0} ${s.kind === "news" ? "stored" : "events"}` : "never gathered",
    s.kind === "news" ? `${s.stored_7d ?? 0} in 7 days` : null,
  ].filter(Boolean).join(" · ");
  return (
    <li className="space-y-1 px-4 py-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_9rem_8rem]">
        {s.url ? (
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="truncate text-base underline underline-offset-4">{s.name || s.url}</a>
        ) : <span className="truncate text-base">{s.name}</span>}
        <span className="hidden text-right text-sm tabular-nums sm:block">{v.kept} kept</span>
        <span className="hidden text-right text-sm tabular-nums sm:block">{valueLine(v).split(" · ")[1]}</span>
        <span className={`text-right text-sm font-medium ${st.tone}`}>{st.text}</span>
      </div>
      <p className="text-sm tabular-nums text-muted-foreground sm:hidden">{valueLine(v)}</p>
      {low && <p className="text-sm font-medium text-attention-foreground">Low value</p>}
      <p className="text-sm text-muted-foreground">{meta}</p>
      {s.active && (s.last_error || (s.health === "broken" && s.health_reason)) && (
        <p className="break-words text-sm text-destructive-ink">{s.last_error || s.health_reason}</p>
      )}
    </li>
  );
}

function FeedRow({ f, sorted }: { f: AdminFeedSources; sorted: boolean }) {
  const flagged = f.sources.filter(needsLook).length;
  const median = medianCostPerKept(f.sources.filter((s) => s.active).map(figures));
  const rows = sorted ? f.sources : [...f.sources].sort((a, b) => Number(needsLook(b)) - Number(needsLook(a)));
  return (
    <Collapsible asChild>
      <li>
        <CollapsibleTrigger className="group grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2 text-left">
          <span className="min-w-0">
            <span className="block truncate text-base font-medium">{f.name}</span>
            <span className="block truncate text-sm text-muted-foreground">
              {f.owner} · {f.sources.length} {f.sources.length === 1 ? "source" : "sources"} · {creditsLabel(feedCredits(f))}
              {flagged > 0 && <span className="text-destructive-ink"> · {flagged} to check</span>}
            </span>
          </span>
          <ChevronDown aria-hidden className="h-5 w-5 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          {f.sources.length === 0 ? <p className="px-4 pb-3 text-sm text-muted-foreground">No sources.</p> : (
            <ul className="divide-y border-t bg-muted/40">
              {rows.map((s) => <SourceRow key={`${s.kind}-${s.id}`} s={s} low={s.active && isLowValue(figures(s), median)} />)}
            </ul>
          )}
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}

/** Every customer feed's sources, read-only, for troubleshooting. Closed until asked for; nothing loads before then. */
export function FeedSourcesPanel() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sorted, setSorted] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-feed-sources"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_feed_sources" as never);
      if (error) throw error;
      return (data as unknown as AdminFeedSources[]) ?? [];
    },
  });
  const feeds = useMemo(() => {
    const shown = (data ?? []).filter((f) => matchesFeed(f, q));
    return sorted ? byCredits(shown) : shown;
  }, [data, q, sorted]);

  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <section>
        <CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-3 text-left">
          <span className="text-lg font-semibold">Customer sources</span>
          <ChevronDown aria-hidden className="h-5 w-5 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="space-y-4 pt-4" aria-busy={isLoading}>
            <div className="flex flex-wrap items-center gap-3">
              <Input aria-label="Filter sources" placeholder="Feed, customer or source" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 max-w-md flex-1 basis-64" />
              <Button type="button" variant="outline" className="min-h-11 text-base" aria-pressed={sorted} onClick={() => setSorted((v) => !v)}>
                {sorted ? "Sorted by credits" : "Sort by credits"}
              </Button>
            </div>
            {isLoading ? <Skeleton className="h-32 w-full rounded-xl" /> : isError ? (
              <InlineError message="Couldn't load sources." actionLabel="Try again" onAction={() => void refetch()} />
            ) : feeds.length === 0 ? (
              <p className="text-base text-muted-foreground">No match.</p>
            ) : (
              <ul className="divide-y rounded-xl border bg-card">{feeds.map((f) => <FeedRow key={f.topic_id} f={f} sorted={sorted} />)}</ul>
            )}
          </div>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}
