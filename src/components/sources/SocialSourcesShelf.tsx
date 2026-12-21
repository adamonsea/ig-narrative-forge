import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { InlineError } from "@/components/ui/editorial";
import { WorkspaceDrawer } from "@/components/workspace/WorkspaceDrawer";
import { addSocialChannel, gatherSocial } from "@/lib/social.functions";
import { socialStatus } from "@/lib/socialSources";
import { useTopicSocial } from "@/hooks/useTopicSocial";
import { cn } from "@/lib/utils";
import { SourceStatusButton } from "./SourceStatusButton";

const ADD_ERRORS: Record<string, string> = {
  not_channel: "That isn't a channel. Paste a channel link or @handle.",
  not_found: "We couldn't find that channel. Check the link.",
};

/**
 * The YouTube channels a feed follows for Shorts. Shown only on feeds with social sources switched on.
 * One status per channel (Checking, Can't read, Quiet; nothing when fine), same as every other source.
 */
export function SocialSourcesShelf({ topicId }: { topicId: string }) {
  const { social, refresh, setSourceActive } = useTopicSocial(topicId);
  const add = useServerFn(addSocialChannel);
  const gather = useServerFn(gatherSocial);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gathering, setGathering] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!social.enabled) return null;

  const now = Date.now();
  const active = social.sources.filter((s) => s.is_active);
  const archived = social.sources.filter((s) => !s.is_active);

  const submit = async () => {
    if (!input.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const res = await add({ data: { topicId, input: input.trim() } });
      if (res.ok) { setOpen(false); setInput(""); await refresh(); }
      else setError(ADD_ERRORS[res.reason] ?? "The channel couldn't be added. Try again.");
    } catch { setError("The channel couldn't be added. Try again."); }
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
    <section aria-labelledby="social-sources-heading" className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <h3 id="social-sources-heading" className="text-lg font-semibold text-foreground">YouTube channels</h3>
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

      {social.sources.length === 0 ? (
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
