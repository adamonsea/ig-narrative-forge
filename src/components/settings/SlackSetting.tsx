import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { feedSlack } from "@/lib/slack.functions";
import { SettingLoadError, SettingRow } from "@/components/settings/SettingRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { InlineError } from "@/components/ui/editorial";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { SLACK, SLACK_MODES, isSlackWebhook, type SlackChannelView, type SlackMode, type SlackView } from "@/lib/slackRules";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AddToSlackButton } from "@/components/settings/AddToSlackButton";
import { RememberedFold } from "@/components/settings/RememberedFold";
import type { SlackAction, SlackReply } from "@/lib/slack.server";

const LABEL = "Post new stories to Slack";
const BAD_ADDRESS = "Use an address that starts https://hooks.slack.com/services/";
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type Reply = SlackReply;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
/** What Slack's screen sent back (?slack=connected|cancelled|failed), read once and then cleared from the address. */
function returned(): { ok: boolean; text: string } | null {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  const r = q.get("slack");
  if (!r) return null;
  const why = q.get("why");
  q.delete("slack"); q.delete("why");
  window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}${window.location.hash}`);
  return r === "connected" ? { ok: true, text: "Connected" } : { ok: false, text: why || (r === "cancelled" ? "Slack wasn't connected. Nothing was saved." : "Slack didn't finish connecting. Try again.") };
}

/** Settings → Share: one feed's Slack channels (up to 5). Addresses are held server-side; only their last 4 characters come back. */
export function SlackSetting({ topicId }: { topicId: string }) {
  const [view, setView] = useState<SlackView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tested, setTested] = useState<string | null>(null);
  const [testedOn, setTestedOn] = useState<{ id: string; text: string } | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [newLink, setNewLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { const r = returned(); if (r?.ok) setTested(r.text); else if (r) setError(r.text); }, []);

  const send = useServerFn(feedSlack);
  const call = useCallback(async (body: SlackAction): Promise<Reply | null> => {
    try { return await send({ data: { topicId, ...body } }); } catch { return null; }
  }, [send, topicId]);

  const load = useCallback(async () => {
    setLoadFailed(false);
    const r = await call({ action: "status" });
    if (r?.view) setView(r.view); else setLoadFailed(true);
  }, [call]);
  useEffect(() => { void load(); }, [load]);

  const act = async (body: SlackAction) => {
    setBusy(true); setError(null); setTested(null); setTestedOn(null);
    const r = await call(body);
    setBusy(false);
    if (r?.view) setView(r.view);
    if (!r || r.ok === false) { setError(r?.error ?? "That didn't work. Try again."); return null; }
    return r;
  };
  const connect = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = address.trim();
    if (!isSlackWebhook(url)) { setError(BAD_ADDRESS); return; }
    if (await act({ action: "save", webhookUrl: url })) setAddress("");
  };
  const test = async (channelId: string) => {
    const r = await act({ action: "test", channelId });
    if (r?.test) setTestedOn({ id: channelId, text: r.test.ok ? "Sent" : r.test.detail });
  };

  /** Add to Slack adds a channel; with a channel named it replaces that one only. */
  const addToSlack = async (channelId?: string) => {
    const r = await act(channelId ? { action: "start", channelId } : { action: "start" });
    if (r?.go) window.location.assign(r.go);
  };
  const makeLink = async () => {
    setCopied(false);
    const r = await act({ action: "makeLink" });
    if (r?.link) setNewLink(r.link.url);
  };
  const copy = async () => {
    if (!newLink) return;
    try { await navigator.clipboard.writeText(newLink); setCopied(true); } catch { setCopied(false); }
  };
  const connectLinks = view && (
    <div className="space-y-3">
      <Button variant="ghost" className="min-h-11 px-0 underline underline-offset-2 hover:bg-transparent" disabled={busy || !view.canAdd} onClick={() => void makeLink()}>Send a connect link</Button>
      {newLink && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Send this to the person who looks after the Slack channel. It works once and is shown only now.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input readOnly value={newLink} aria-label="Connect link" onFocus={(e) => e.currentTarget.select()} className="min-h-11 text-base" />
            <Button variant="outline" className="min-h-11" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</Button>
          </div>
        </div>
      )}
      {view.links.length > 0 && (
        <ul aria-label="Open connect links" className="divide-y divide-border rounded-xl border border-border">
          {view.links.map((l) => (
            <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-1">
              <span className="text-sm text-muted-foreground">Link open until {day(l.expiresAt)}</span>
              <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => void act({ action: "cancelLink", linkId: l.id })}>Cancel</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  if (loadFailed) return <SettingLoadError onRetry={() => void load()} what="Slack" />;
  if (!view) return <div className="py-5" aria-busy="true"><Skeleton className="h-11 w-full" /></div>;

  const channelRow = (c: SlackChannelView) => {
    const who = c.via === "link" ? "via connect link" : c.by ? `by ${c.by}` : null;
    const last = c.sends[0];
    const meta = [who, c.at ? day(c.at) : null, last ? `Last: ${last.skipped ? "Skipped" : last.ok ? "Sent" : "Failed"} ${when(last.at)}` : null].filter(Boolean).join(" · ");
    const open = history === c.id;
    return (
      <li key={c.id} className="space-y-3 px-4 py-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4">
          <div className="min-w-0">
            <p className="truncate text-base font-medium">{c.label}</p>
            {meta && <p className="text-sm text-muted-foreground">{meta}</p>}
          </div>
          <Switch aria-label={`Post to ${c.label}`} checked={c.enabled} disabled={busy} onCheckedChange={(on) => void act({ action: "toggle", channelId: c.id, on })} />
        </div>
        {c.offReason && !c.enabled && <InlineError message={`Switched off. ${c.offReason}. Connect it again with Change channel.`} />}
        <Select value={c.mode} disabled={busy} onValueChange={(mode) => void act({ action: "mode", channelId: c.id, mode: mode as SlackMode })}>
          <SelectTrigger aria-label={`What to post to ${c.label}`} className="min-h-11 w-full text-base sm:w-64"><SelectValue /></SelectTrigger>
          <SelectContent>{SLACK_MODES.map((m) => <SelectItem key={m.value} value={m.value} className="min-h-11 text-base">{m.label}</SelectItem>)}</SelectContent>
        </Select>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void test(c.id)}>Send a test</Button>
          <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => void addToSlack(c.id)}>Change channel</Button>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" className="min-h-11" disabled={busy}>Remove</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove {c.channel ? `#${c.channel}` : "this channel"}?</AlertDialogTitle>
                <AlertDialogDescription>Stories stop going to this channel.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => void act({ action: "remove", channelId: c.id })} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Remove</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {c.sends.length > 0 && (
            <Button variant="ghost" className="min-h-11" aria-expanded={open} aria-controls={`slack-history-${c.id}`} onClick={() => setHistory(open ? null : c.id)}>History</Button>
          )}
          {testedOn?.id === c.id && <p role="status" className="text-sm text-muted-foreground">{testedOn.text}</p>}
        </div>
        {open && (
          <ul id={`slack-history-${c.id}`} aria-label={`Recent posts to ${c.label}`} className="divide-y divide-border rounded-xl bg-muted/40">
            {c.sends.map((s) => (
              <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 px-4 py-3">
                <span className="truncate text-base">{s.headline}</span>
                <span className={s.ok || s.skipped ? "text-sm text-muted-foreground" : "text-sm text-destructive-ink"}>{s.skipped ? "Skipped · already sent" : s.ok ? "Sent" : "Failed"}</span>
                <span className="col-span-2 text-sm text-muted-foreground">{when(s.at)}{!s.ok && !s.skipped && s.detail ? ` · ${s.detail}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <SettingRow id="slack" label={LABEL} stack hint="Pick the channel in Slack. Each story goes to a channel once.">
      <div className="space-y-4">
        {view.channels.length > 0 && (
          <ul aria-label="Slack channels" className="divide-y divide-border rounded-xl border border-border">{view.channels.map(channelRow)}</ul>
        )}
        {tested && <p role="status" className="text-sm text-muted-foreground">{tested}</p>}
        {error && <p id="slack-error" role="alert" className="text-sm text-destructive-ink">{error}</p>}
        <AddToSlackButton onClick={() => void addToSlack()} disabled={busy || !view.canAdd} />
        {!view.canAdd && <p className="text-sm text-muted-foreground">{SLACK.full}</p>}
        {connectLinks}
        {view.canAdd && (
          <RememberedFold foldKey="slack-webhook" label="Use a webhook address instead">
            <form onSubmit={(e) => void connect(e)} className="flex flex-col gap-2 sm:flex-row" noValidate>
              <Input
                type="url" inputMode="url" autoComplete="off" aria-label="Slack webhook address" aria-invalid={!!error}
                aria-describedby={error ? "slack-error" : undefined} placeholder="https://hooks.slack.com/services/…"
                value={address} onChange={(e) => { setAddress(e.target.value); setError(null); }} className="min-h-11 text-base"
              />
              <Button type="submit" variant="outline" className="min-h-11" disabled={busy || !address.trim()}>Connect</Button>
            </form>
            <p className="mt-2 text-sm text-muted-foreground">In Slack, create an app, switch on Incoming Webhooks and add it to a channel. <a className="underline underline-offset-2 hover:text-foreground" href={SLACK.guide} target="_blank" rel="noreferrer">Slack's guide</a></p>
          </RememberedFold>
        )}
      </div>
    </SettingRow>
  );
}
