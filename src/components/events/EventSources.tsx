import type { ManualGather } from '@/hooks/useManualGather';
import { SourceGatherControl } from '@/components/sources/SourceGatherControl';
import { useCallback, useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Archive, ExternalLink, Loader2, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { eventSourceKindLabel, hiddenSentence, londonToday, previewSentence } from "@/lib/whatsOn";
import { eventSourceHealth, type HealthVerdict } from "@/lib/sourceHealth";
import { SourceDots } from "@/components/sources/SourceDots";
import { SourceIcon } from "@/components/sources/SourceCard";
import { Figure, HealthLine, InfoTip, PanelSection } from "@/components/sources/SourcePanelParts";
import { InlineError, SaveIndicator } from "@/components/ui/editorial";
import { sourceErrorMessage } from "@/lib/userFacingError";

interface EventSource {
  id: string;
  url: string;
  name: string;
  kind: string;
  auto_publish: boolean;
  is_active: boolean;
  last_checked_at: string | null;
  last_error: string | null;
  consecutive_empty_checks: number;
  consecutive_failures?: number;
}

interface Preview {
  kind: string;
  found: number;
  excluded?: number | undefined;
  name: string;
  error: string | null;
  examples: { title: string; start_date: string }[];
}

export const host = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
};

export const withScheme = (raw: string) => {
  const t = raw.trim();
  return t && !/^(https?|webcal):\/\//i.test(t) ? `https://${t}` : t.replace(/^webcal:\/\//i, "https://");
};

export async function callReader(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("scrape-whats-on", { body });
  if (error) {
    let details: any = null;
    if (error instanceof FunctionsHttpError) details = await error.context.json().catch(() => null);
    return { data: details, failed: true as const, message: sourceErrorMessage(details?.error ?? error) };
  }
  return { data, failed: false as const, message: null };
}

/**
 * Step two of Add source for a what's-on page or calendar feed: preview what's there, then add.
 * New events wait on the Desk (or go straight to Live once Source Autopilot is on).
 */
export function EventSourceAddPanel({ topicId, url, onSaved }: { topicId: string; url: string; onSaved: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Read the page as soon as the step opens: the link is already there.
  useEffect(() => {
    let cancelled = false;
    const target = withScheme(url);
    setPreview(null);
    if (!target) return;
    setBusy("preview");
    callReader({ action: "preview", topicId, url: target }).then((res) => {
      if (cancelled) return;
      setBusy(null);
      if (res.failed) {
        setPreview({ kind: "whats_on_page", found: 0, name: "", error: res.message, examples: [] });
        return;
      }
      setPreview(res.data);
      setName(res.data?.name ?? "");
    });
    return () => { cancelled = true; };
  }, [topicId, url, previewKey]);

  const retryPreview = () => {
    setPreview(null);
    setPreviewKey((key) => key + 1);
  };

  const save = async () => {
    setBusy("save");
    setSaveError(null);
    const res = await callReader({ action: "save", topicId, url: withScheme(url), name: name.trim() || undefined, kind: preview?.kind });
    setBusy(null);
    if (res.failed) {
      setSaveError(res.message);
      return;
    }
    toast({ title: `${eventSourceKindLabel(res.data?.kind)} added` });
    queryClient.invalidateQueries({ queryKey: ["event-desk", topicId] });
    onSaved();
  };

  const example = preview?.examples?.[0] ?? null;
  const usable = preview && !preview.error;

  if (!preview) {
    return (
      <div className="space-y-3" aria-live="polite" role="status" aria-label="Reading this page">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-2/5" />
        <div className="space-y-2 pt-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" aria-live="polite">
      {preview.error ? (
        <InlineError message={preview.error} actionLabel="Try again" onAction={retryPreview} />
      ) : (
        <p className={preview.found > 0 ? "text-base" : "text-base text-muted-foreground"}>
          {preview.found > 0
            ? previewSentence(preview.found, example)
            : (preview.excluded ?? 0) > 0
              ? "None of the events here are in your area."
              : "No upcoming dates found. You can add this source."}
        </p>
      )}
      {preview.found > 0 && hiddenSentence(preview.excluded) && <p className="text-sm text-muted-foreground">{hiddenSentence(preview.excluded)}</p>}
      {saveError && <InlineError message={saveError} actionLabel="Try again" onAction={() => void save()} />}
      {usable && (
        <>
          <div className="space-y-2">
            <Label htmlFor="events-source-name" className="text-sm">Name</Label>
            <Input id="events-source-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </div>
          <Button onClick={save} disabled={busy !== null}>
            {busy === "save" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Add
          </Button>
        </>
      )}
    </div>
  );
}

export interface EventSourceCardData extends EventSource {
  verdict: HealthVerdict;
  upcoming: number;
  dots: number[];
}

type DeckError = {
  id: string;
  area: "gather" | "publish" | "settings" | "more";
  message: string;
  operation?: "archive" | "restore" | "remove" | undefined;
};

const lastSevenDays = () => Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Europe/London" }));

/**
 * The feed's events sources for the Sources tab: health, 7-day dots (new events per day),
 * how many are coming up in the feed, and the owner actions. Event items live on the Desk.
 */
export function useEventSourcesDeck(topicId: string | undefined, reloadKey = 0, manual?: ManualGather) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [sources, setSources] = useState<EventSourceCardData[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; area: "publish" | "settings" } | null>(null);
  const [checkResult, setCheckResult] = useState<{ id: string; message: string } | null>(null);
  const [deckError, setDeckError] = useState<DeckError | null>(null);

  const markSaved = useCallback((id: string, area: "publish" | "settings") => {
    setSaved({ id, area });
    window.setTimeout(() => setSaved((current) => current?.id === id && current.area === area ? null : current), 2000);
  }, []);

  const load = useCallback(async () => {
    if (!topicId) return;
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const [{ data: rows }, { data: evs }, { data: fresh }] = await Promise.all([
      supabase.from("event_sources").select("id, url, name, kind, auto_publish, is_active, last_checked_at, last_error, consecutive_empty_checks, consecutive_failures").eq("topic_id", topicId).order("created_at"),
      supabase.from("events").select("event_source_id").eq("topic_id", topicId).eq("status", "published").not("event_source_id", "is", null).gte("start_date", londonToday()).limit(2000),
      supabase.from("events").select("event_source_id, created_at").eq("topic_id", topicId).not("event_source_id", "is", null).gte("created_at", since).limit(2000),
    ]);
    const counts: Record<string, number> = {};
    for (const e of (evs as any[]) ?? []) counts[e.event_source_id] = (counts[e.event_source_id] ?? 0) + 1;
    const days = lastSevenDays();
    const perDay: Record<string, number[]> = {};
    for (const e of (fresh as any[]) ?? []) {
      const d = new Date(e.created_at).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
      const idx = days.indexOf(d);
      if (idx < 0) continue;
      (perDay[e.event_source_id] ??= Array(7).fill(0))[idx]! += 1;
    }
    setSources(((rows as unknown as EventSource[]) ?? []).map((s) => ({
      ...s,
      upcoming: counts[s.id] ?? 0,
      dots: perDay[s.id] ?? Array(7).fill(0),
      verdict: eventSourceHealth({ lastError: s.last_error, lastCheckedAt: s.last_checked_at, consecutiveFailures: s.consecutive_failures, upcoming: counts[s.id] ?? 0 }),
    })));
  }, [topicId]);

  useEffect(() => { load(); }, [load, reloadKey]);

  const changed = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["event-desk", topicId] });
    queryClient.invalidateQueries({ queryKey: ["whats-on", topicId] });
    load();
  }, [queryClient, topicId, load]);

  const setAutoPublish = async (s: EventSource, on: boolean) => {
    setDeckError(null);
    setSources((list) => list.map((x) => (x.id === s.id ? { ...x, auto_publish: on } : x)));
    const { data, error } = await (supabase.rpc as any)("set_event_source_auto_publish", { p_source_id: s.id, p_on: on });
    if (error) {
      setSources((list) => list.map((x) => (x.id === s.id ? { ...x, auto_publish: !on } : x)));
      setDeckError({ id: s.id, area: "publish", message: "Couldn't save this publishing choice." });
      return;
    }
    const moved = Number(data) || 0;
    if (on && moved > 0) {
      toast({ title: `${moved} waiting from ${s.name} went Live.`, duration: 3000 });
    } else {
      markSaved(s.id, "publish");
    }
    changed();
  };

  const saveEdit = async (s: EventSource, name: string, url: string) => {
    setDeckError(null);
    const newUrl = withScheme(url);
    const body: Record<string, unknown> = { action: "update", sourceId: s.id };
    if (name.trim() && name.trim() !== s.name) body['name'] = name.trim();
    if (newUrl && newUrl !== s.url) body['url'] = newUrl;
    if (!body['name'] && !body['url']) return true;
    setBusy(s.id);
    const res = await callReader(body);
    setBusy(null);
    if (res.failed) {
      setDeckError({ id: s.id, area: "settings", message: "Couldn't save this source. Check the link and try again." });
      return false;
    }
    markSaved(s.id, "settings");
    changed();
    return true;
  };

  /** The one Gather: check this source now. */
  const gather = async (s: EventSource) => {
    if (manual) { await manual.request(s.id, 'events'); return; }
    setDeckError(null);
    setCheckResult(null);
    setBusy(s.id);
    const res = await callReader({ action: "refresh", sourceId: s.id });
    setBusy(null);
    if (res.failed) setDeckError({ id: s.id, area: "gather", message: res.message });
    else setCheckResult({ id: s.id, message: previewSentence(res.data?.found ?? 0) });
    changed();
  };

  const setActive = async (s: EventSource, active: boolean) => {
    setDeckError(null);
    setBusy(s.id);
    const { error } = await supabase.from("event_sources").update({ is_active: active, updated_at: new Date().toISOString() } as any).eq("id", s.id);
    setBusy(null);
    if (error) { setDeckError({ id: s.id, area: "more", message: "Couldn't change this source.", operation: active ? "restore" : "archive" }); return; }
    toast({ title: active ? "Restored" : "Archived", description: active ? `${s.name} is checked again twice a day.` : `${s.name} won't be checked. Events already in your feed stay until they've happened.` });
    changed();
  };

  const remove = async (s: EventSource) => {
    if (!confirm(`Remove ${s.name}? Its upcoming events will come off your feed and weekly email.`)) return false;
    setDeckError(null);
    setBusy(s.id);
    const res = await callReader({ action: "remove", sourceId: s.id });
    setBusy(null);
    if (res.failed) { setDeckError({ id: s.id, area: "more", message: "Couldn't remove this source.", operation: "remove" }); return false; }
    changed();
    return true;
  };

  return { manual, sources, busy, saved, checkResult, deckError, setAutoPublish, saveEdit, gather, archive: (s: EventSource) => setActive(s, false), restore: (s: EventSource) => setActive(s, true), remove, reload: load };
}

type Deck = ReturnType<typeof useEventSourcesDeck>;

/** Everything about one events source, in the same right-hand panel the Desk uses. */
export function EventSourcePanel({ source, deck, onClose }: { source: EventSourceCardData | null; deck: Deck; onClose: () => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  useEffect(() => { setName(source?.name ?? ""); setUrl(source?.url ?? ""); }, [source?.id, source?.name, source?.url]);
  const busy = Boolean(source && deck.busy === source.id);
  const archived = source?.is_active === false;
  const changed = source && (name.trim() !== source.name || withScheme(url) !== source.url);

  return (
    <Sheet open={Boolean(source)} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="panel" onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
        {source && (
          <>
            <SheetHeader className="space-y-4 p-6 pr-12 text-left">
              <div className="flex items-center gap-3">
                <SourceIcon domain={host(source.url)} kind="events" size="lg" />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-2xl font-semibold leading-snug">{source.name}</SheetTitle>
                  <SheetDescription asChild>
                    <p className="truncate text-sm text-muted-foreground">
                      {eventSourceKindLabel(source.kind)} ·{" "}
                      <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
                        {host(source.url)}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </p>
                  </SheetDescription>
                </div>
              </div>
              {archived ? <p className="rounded-lg bg-muted p-3 text-base">Archived. It isn't checked until you restore it.</p> : <HealthLine verdict={source.verdict} />}
              <div className="flex flex-wrap gap-2">
                {archived ? (
                  <Button onClick={() => deck.restore(source)} disabled={busy}><RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />Restore</Button>
                ) : deck.manual ? (
                  <SourceGatherControl manual={deck.manual} sourceId={source.id} kind="events" name={source.name}
                    lastGatheredAt={source.last_checked_at} onGather={() => void deck.gather(source)} />
                ) : (
                  <Button onClick={() => deck.gather(source)} disabled={busy}>
                    <RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />{busy ? "Checking…" : "Gather now"}
                  </Button>
                )}
                {!archived && source.verdict.health === "failing" && (
                  <Button variant="outline" asChild>
                    <a href={source.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />Open page</a>
                  </Button>
                )}
              </div>
              {deck.checkResult?.id === source.id && <p role="status" className="text-sm text-muted-foreground">{deck.checkResult.message}</p>}
              {deck.deckError?.id === source.id && deck.deckError.area === "gather" && (
                <InlineError message={deck.deckError.message} actionLabel="Try again" onAction={() => void deck.gather(source)} />
              )}
            </SheetHeader>

            <PanelSection title="Last 7 days">
              <SourceDots counts={source.dots} size="lg" />
              <div className="grid grid-cols-2 gap-2">
                <Figure value={source.dots.reduce((a, b) => a + b, 0)} label="new events found" />
                <Figure value={source.upcoming} label="coming up in the feed" />
              </div>
              <p className="text-base text-muted-foreground">
                Last checked: {source.last_checked_at ? formatDistanceToNow(new Date(source.last_checked_at), { addSuffix: true }) : "not yet"}
              </p>
            </PanelSection>

            <PanelSection title="Publishing">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-2">
                  <Label htmlFor={`auto-${source.id}`} className="text-base font-normal leading-snug">Source Autopilot</Label>
                  <InfoTip label="About Source Autopilot">{source.auto_publish ? "New events go straight to Live." : "New events wait for your OK on the Desk."}</InfoTip>
                </div>
                <div className="flex items-center gap-3">
                  <SaveIndicator state={deck.saved?.id === source.id && deck.saved.area === "publish" ? "saved" : null} />
                  <Switch id={`auto-${source.id}`} checked={source.auto_publish} onCheckedChange={(on) => deck.setAutoPublish(source, on)} />
                </div>
              </div>
              {deck.deckError?.id === source.id && deck.deckError.area === "publish" && (
                <InlineError message={deck.deckError.message} actionLabel="Try again" onAction={() => void deck.setAutoPublish(source, !source.auto_publish)} />
              )}
            </PanelSection>

            <PanelSection title="Settings">
              <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await deck.saveEdit(source, name, url); }}>
                <div className="space-y-2">
                  <Label htmlFor={`name-${source.id}`} className="text-sm text-muted-foreground">Name</Label>
                  <Input id={`name-${source.id}`} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`url-${source.id}`} className="text-sm text-muted-foreground">Link</Label>
                  <Input id={`url-${source.id}`} inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} />
                </div>
                <div className="flex items-center gap-3">
                  <Button type="submit" variant="outline" disabled={!changed || busy}>
                    {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Save changes
                  </Button>
                  <SaveIndicator state={deck.saved?.id === source.id && deck.saved.area === "settings" ? "saved" : null} />
                </div>
                {deck.deckError?.id === source.id && deck.deckError.area === "settings" && (
                  <InlineError message={deck.deckError.message} actionLabel="Try again" onAction={() => void deck.saveEdit(source, name, url)} />
                )}
              </form>
            </PanelSection>

            <PanelSection title="More">
              <div className="flex flex-wrap gap-2">
                {!archived && <Button variant="outline" onClick={() => deck.archive(source)} disabled={busy}><Archive className="mr-2 h-4 w-4" aria-hidden="true" />Archive</Button>}
                <Button variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={busy}
                  onClick={async () => { if (await deck.remove(source)) onClose(); }}>
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Remove
                </Button>
              </div>
              {deck.deckError?.id === source.id && deck.deckError.area === "more" && (
                <InlineError
                  message={deck.deckError.message}
                  actionLabel="Try again"
                  onAction={() => {
                    if (deck.deckError?.operation === "remove") void deck.remove(source);
                    else if (deck.deckError?.operation === "restore") void deck.restore(source);
                    else void deck.archive(source);
                  }}
                />
              )}
            </PanelSection>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
