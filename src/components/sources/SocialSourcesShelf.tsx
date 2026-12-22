import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { InlineError } from "@/components/ui/editorial";
import { WorkspaceDrawer } from "@/components/workspace/WorkspaceDrawer";
import { addBlueskyAccount, addSocialChannel, dismissBlueskySuggestion, dismissSocialSuggestion, gatherBluesky, gatherSocial, suggestBlueskyAccounts, suggestSocialChannels } from "@/lib/social.functions";
import { channelAddError, channelUrl, postingRate, socialStatus, suggestError } from "@/lib/socialSources";
import { accountAddError, accountSuggestError, postRate, profileUrl } from "@/lib/blueskySources";
import { ChannelSuggestions, type SuggestionItem, type SuggestionsView } from "./ChannelSuggestions";
import { useTopicSocial } from "@/hooks/useTopicSocial";
import { cn } from "@/lib/utils";
import { SourceStatusButton } from "./SourceStatusButton";

type Platform = "youtube" | "bluesky";
const cap = (s: string) => s.replace(/^a/, "A");

/** The words each platform uses; everything else is shared. */
const WORDS = {
  youtube: {
    heading: "YouTube", add: "Add a YouTube channel", field: "Channel link or @handle", placeholder: "youtube.com/@channel", kind: "YouTube Shorts",
    gather: "Gather Shorts", gatherFailed: "Shorts can't be gathered yet.", empty: "No channels yet.", suggest: "Suggest channels",
    loadFailed: "Couldn't load YouTube channels.", loading: "Loading YouTube channels",
  },
  bluesky: {
    heading: "Bluesky", add: "Add a Bluesky account", field: "Handle or profile link", placeholder: "name.bsky.social", kind: "Bluesky posts",
    gather: "Gather posts", gatherFailed: "Posts can't be gathered just now.", empty: "No accounts yet.", suggest: "Suggest accounts",
    loadFailed: "Couldn't load Bluesky accounts.", loading: "Loading Bluesky accounts",
  },
} as const;

/**
 * The YouTube channels or Bluesky accounts a feed follows. Shown only on feeds with social sources switched on.
 * One status per source (Checking, Can't read, Quiet; nothing when fine), same as every other source.
 */
export function SocialSourcesShelf({ topicId, platform = "youtube", addedChannel = null }: { topicId: string; platform?: Platform; addedChannel?: string | null }) {
  const { social, loading, failed, refresh, setSourceActive } = useTopicSocial(topicId);
  const w = WORDS[platform];
  const bsky = platform === "bluesky";
  const addChannel = useServerFn(addSocialChannel);
  const addAccount = useServerFn(addBlueskyAccount);
  const gatherShorts = useServerFn(gatherSocial);
  const gatherPosts = useServerFn(gatherBluesky);
  const suggestChannels = useServerFn(suggestSocialChannels);
  const suggestAccounts = useServerFn(suggestBlueskyAccounts);
  const dismissChannel = useServerFn(dismissSocialSuggestion);
  const dismissAccount = useServerFn(dismissBlueskySuggestion);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gathering, setGathering] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [suggested, setSuggested] = useState<SuggestionsView | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedName, setAddedName] = useState<string | null>(null);
  // The YouTube shelf carries the shared loading and failed states, so they show once.
  if (bsky ? !social.enabled || loading || failed : !social.enabled && !loading && !failed) return null;

  const addError = (reason?: string) => (bsky ? accountAddError(reason) : channelAddError(reason));
  const add = (value: string) => (bsky ? addAccount : addChannel)({ data: { topicId, input: value } });
  const suggestions = async (): Promise<{ ok: true; items: SuggestionItem[] } | { ok: false; message: string }> => {
    if (bsky) {
      const res = await suggestAccounts({ data: { topicId } });
      return res.ok
        ? { ok: true, items: res.suggestions.map((s) => ({ id: s.did, name: s.name, href: profileUrl(s.did), cover: s.avatar, round: true, rate: cap(postRate(s.posts)), matches: s.matches })) }
        : { ok: false, message: accountSuggestError() };
    }
    const res = await suggestChannels({ data: { topicId } });
    return res.ok
      ? { ok: true, items: res.suggestions.map((s) => ({ id: s.channelId, name: s.name, href: channelUrl(s.channelId), cover: s.cover, rate: cap(postingRate(s.shorts)), matches: s.matches })) }
      : { ok: false, message: suggestError(res.reason) };
  };

  const without = (id: string) => setSuggested((v) => (v?.state === "done" ? { state: "done", items: v.items.filter((i) => i.id !== id) } : v));
  const runSuggest = async () => {
    setSuggested({ state: "loading" });
    try {
      const res = await suggestions();
      setSuggested(res.ok ? { state: "done", items: res.items } : { state: "error", message: res.message });
    } catch { setSuggested({ state: "error", message: bsky ? accountSuggestError() : suggestError() }); }
  };
  const addSuggested = async (s: SuggestionItem) => {
    if (addingId) return;
    setAddingId(s.id);
    try {
      const res = await add(s.id);
      if (res.ok) { without(s.id); setAddedName(res.name); await refresh(); }
      else setSuggested({ state: "error", message: addError(res.reason) });
    } catch { setSuggested({ state: "error", message: addError() }); }
    setAddingId(null);
  };
  const dismissSuggested = async (s: SuggestionItem) => {
    without(s.id);
    try {
      if (bsky) await dismissAccount({ data: { topicId, did: s.id } });
      else await dismissChannel({ data: { topicId, channelId: s.id } });
    } catch { /* stays hidden here; it may return on the next visit */ }
  };

  const now = Date.now();
  const sources = social.sources.filter((s) => s.platform === platform);
  const active = sources.filter((s) => s.is_active);
  const archived = sources.filter((s) => !s.is_active);

  const submit = async () => {
    if (!input.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const res = await add(input.trim());
      if (res.ok) { setOpen(false); setInput(""); setAddedName(res.name); await refresh(); }
      else setError(addError(res.reason));
    } catch { setError(addError()); }
    setBusy(false);
  };

  const runGather = async () => {
    if (gathering) return;
    setGathering(true); setNote(null);
    try {
      const res = await (bsky ? gatherPosts : gatherShorts)({ data: { topicId } });
      setNote(!res.ok ? w.gatherFailed : res.added > 0 ? `${res.added} new` : "Nothing new");
      await refresh();
    } catch { setNote(w.gatherFailed); }
    setGathering(false);
    window.setTimeout(() => setNote(null), 5000);
  };

  const headingId = `social-sources-heading-${platform}`;
  const inputId = `social-input-${platform}`;
  return (
    <section id={`shelf-${platform}`} aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <h3 id={headingId} className="text-lg font-semibold text-foreground">{w.heading}</h3>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {note && <span role="status" className="text-sm text-muted-foreground">{note}</span>}
          {active.length > 0 && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" className="h-11 w-11" aria-label={w.gather} disabled={gathering} onClick={runGather}>
                    <RefreshCw className={cn("h-4 w-4", gathering && "animate-spin")} aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{w.gather}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          <Button type="button" variant="outline" className="min-h-11" onClick={() => { setError(null); setOpen(true); }}>{w.add}</Button>
        </div>
      </div>

      {(addedName || addedChannel) && <p role="status" className="text-sm text-muted-foreground">Added {addedName || addedChannel} to {w.heading}.</p>}
      {failed ? <InlineError message={w.loadFailed} actionLabel="Retry" onAction={() => { void refresh(); }} /> : loading ? (
        <div aria-label={w.loading} aria-busy="true" className="h-24 rounded-xl bg-muted motion-safe:animate-pulse" />
      ) : sources.length === 0 ? (
        <p className="text-base text-muted-foreground">{w.empty}</p>
      ) : (
        <ul className="space-y-2">
          {[...active, ...archived].map((s) => (
            <li key={s.id} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card p-4", !s.is_active && "opacity-60")}>
              <div className="min-w-0 space-y-1">
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="block truncate rounded text-base font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{s.account_name}</a>
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span>{bsky && s.handle ? `@${s.handle}` : w.kind}</span>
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
        : <Button type="button" variant="link" className="h-auto min-h-11 px-0 text-muted-foreground" onClick={() => { void runSuggest(); }}>{w.suggest}</Button>}

      <WorkspaceDrawer open={open} onOpenChange={setOpen} title={w.add} size="md" autoFocus
        footer={<Button type="button" className="min-h-11" disabled={busy || !input.trim()} onClick={submit}>{busy ? "Adding" : "Add"}</Button>}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Label htmlFor={inputId} className="text-base">{w.field}</Label>
          <Input id={inputId} value={input} onChange={(e) => setInput(e.target.value)} placeholder={w.placeholder} autoComplete="off" inputMode="url" className="min-h-11 text-base" aria-invalid={!!error} />
          {error && <InlineError message={error} />}
        </form>
      </WorkspaceDrawer>
    </section>
  );
}
