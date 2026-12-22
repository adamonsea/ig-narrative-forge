import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { InlineError } from "@/components/ui/editorial";
import { WorkspaceDrawer } from "@/components/workspace/WorkspaceDrawer";
import { addSocialChannel, dismissSocialSuggestion, gatherSocial, suggestSocialChannels } from "@/lib/social.functions";
import { channelAddError, socialStatus, suggestError, type ChannelSuggestion } from "@/lib/socialSources";
import { ChannelSuggestions, type SuggestionsView } from "./ChannelSuggestions";
import { useTopicSocial } from "@/hooks/useTopicSocial";
import { cn } from "@/lib/utils";
import { SourceStatusButton } from "./SourceStatusButton";

/**
 * The YouTube channels a feed follows for Shorts. Shown only on feeds with social sources switched on.
 * One status per channel (Checking, Can't read, Quiet; nothing when fine), same as every other source.
 */
export function SocialSourcesShelf({ topicId, addedChannel = null }: { topicId: string; addedChannel?: string | null }) {
  const { social, loading, failed, refresh, setSourceActive } = useTopicSocial(topicId);
  const add = useServerFn(addSocialChannel);
  const gather = useServerFn(gatherSocial);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gathering, setGathering] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const suggest = useServerFn(suggestSocialChannels);
  const dismiss = useServerFn(dismissSocialSuggestion);
  const [suggested, setSuggested] = useState<SuggestionsView | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedName, setAddedName] = useState<string | null>(null);
  if (!social.enabled && !loading && !failed) return null;

  const without = (id: string) => setSuggested((v) => (v?.state === "done" ? { state: "done", items: v.items.filter((i) => i.channelId !== id) } : v));
  const runSuggest = async () => {
    setSuggested({ state: "loading" });
    try {
      const res = await suggest({ data: { topicId } });
      setSuggested(res.ok ? { state: "done", items: res.suggestions } : { state: "error", message: suggestError(res.reason) });
    } catch { setSuggested({ state: "error", message: suggestError() }); }
  };
  const addSuggested = async (s: ChannelSuggestion) => {
    if (addingId) return;
    setAddingId(s.channelId);
    try {
      const res = await add({ data: { topicId, input: s.channelId } });
      if (res.ok) { without(s.channelId); setAddedName(res.name); await refresh(); }
      else setSuggested({ state: "error", message: channelAddError(res.reason) });
    } catch { setSuggested({ state: "error", message: channelAddError() }); }
    setAddingId(null);
  };
  const dismissSuggested = async (s: ChannelSuggestion) => {
    without(s.channelId);
    try {
      const res = await dismiss({ data: { topicId, channelId: s.channelId } });
      if (res.ok) setSuggested({ state: "done", items: res.suggestions });
    } catch { /* stays hidden here; it may return on the next visit */ }
  };

  const now = Date.now();
  const active = social.sources.filter((s) => s.is_active);
  const archived = social.sources.filter((s) => !s.is_active);

  const submit = async () => {
    if (!input.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const res = await add({ data: { topicId, input: input.trim() } });
      if (res.ok) { setOpen(false); setInput(""); setAddedName(res.name); await refresh(); }
      else setError(channelAddError(res.reason));
    } catch { setError(channelAddError()); }
    setBusy(false);
  };

  const runGather = async () => {
    if (gathering) return;
    setGathering(true); setNote(null);
    try {
      const res = await gather({ data: { topicId } });
      setNote(!res.ok ? "Shorts can't be gathered yet." : res.added > 0 ? `${res.added} new` : "Nothing new");
      await refresh();
    } catch { setNote("Shorts can't be gathered yet."); }
    setGathering(false);
    window.setTimeout(() => setNote(null), 5000);
  };

  return (
    <section id="shelf-youtube" aria-labelledby="social-sources-heading" className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <h3 id="social-sources-heading" className="text-lg font-semibold text-foreground">YouTube</h3>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {note && <span role="status" className="text-sm text-muted-foreground">{note}</span>}
          {active.length > 0 && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" className="h-11 w-11" aria-label="Gather Shorts" disabled={gathering} onClick={runGather}>
                    <RefreshCw className={cn("h-4 w-4", gathering && "animate-spin")} aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Gather Shorts</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          <Button type="button" variant="outline" className="min-h-11" onClick={() => { setError(null); setOpen(true); }}>Add a YouTube channel</Button>
        </div>
      </div>

      {(addedName || addedChannel) && <p role="status" className="text-sm text-muted-foreground">Added {addedName || addedChannel} to YouTube.</p>}
      {failed ? <InlineError message="Couldn't load YouTube channels." actionLabel="Retry" onAction={() => { void refresh(); }} /> : loading ? (
        <div aria-label="Loading YouTube channels" aria-busy="true" className="h-24 rounded-xl bg-muted motion-safe:animate-pulse" />
      ) : social.sources.length === 0 ? (
        <p className="text-base text-muted-foreground">No channels yet.</p>
      ) : (
        <ul className="space-y-2">
          {[...active, ...archived].map((s) => (
            <li key={s.id} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card p-4", !s.is_active && "opacity-60")}>
              <div className="min-w-0 space-y-1">
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="block truncate rounded text-base font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{s.account_name}</a>
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span>YouTube Shorts</span>
                  {s.is_active
                    ? <SourceStatusButton status={socialStatus(s, now)} name={s.account_name} onArchive={() => { void setSourceActive(s.id, false); }} />
                    : <span>Archived</span>}
                </div>
              </div>
              <Button type="button" variant="ghost" className="min-h-11 shrink-0" onClick={() => { void setSourceActive(s.id, !s.is_active); }}>{s.is_active ? "Archive" : "Restore"}</Button>
            </li>
          ))}
        </ul>
      )}

      {suggested
        ? <ChannelSuggestions view={suggested} busyId={addingId} onAdd={(c) => { void addSuggested(c); }} onDismiss={(c) => { void dismissSuggested(c); }} onRetry={() => { void runSuggest(); }} />
        : <Button type="button" variant="link" className="h-auto min-h-11 px-0 text-muted-foreground" onClick={() => { void runSuggest(); }}>Suggest channels</Button>}

      <WorkspaceDrawer open={open} onOpenChange={setOpen} title="Add a YouTube channel" size="md" autoFocus
        footer={<Button type="button" className="min-h-11" disabled={busy || !input.trim()} onClick={submit}>{busy ? "Adding" : "Add"}</Button>}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Label htmlFor="social-channel-input" className="text-base">Channel link or @handle</Label>
          <Input id="social-channel-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="youtube.com/@channel" autoComplete="off" inputMode="url" className="min-h-11 text-base" aria-invalid={!!error} />
          {error && <InlineError message={error} />}
        </form>
      </WorkspaceDrawer>
    </section>
  );
}
