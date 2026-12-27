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
import { SLACK, isSlackWebhook, type SlackView } from "@/lib/slackRules";
import { connectedLine } from "@/lib/slackConnect";
import { AddToSlackButton } from "@/components/settings/AddToSlackButton";
import { RememberedFold } from "@/components/settings/RememberedFold";
import type { SlackReply } from "@/lib/slack.server";

const LABEL = "Post new stories to Slack";
const BAD_ADDRESS = "Use an address that starts https://hooks.slack.com/services/";
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type Reply = SlackReply;
type SlackAction = { action: "status" } | { action: "save"; webhookUrl: string } | { action: "toggle"; on: boolean } | { action: "remove" } | { action: "test" }
  | { action: "start" } | { action: "makeLink" } | { action: "cancelLink"; linkId: string };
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

/** Settings → Share: one feed's Slack channel. The address is held server-side; only its last 4 characters come back. */
export function SlackSetting({ topicId }: { topicId: string }) {
  const [view, setView] = useState<SlackView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tested, setTested] = useState<string | null>(null);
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
    setBusy(true); setError(null); setTested(null);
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
  const test = async () => {
    const r = await act({ action: "test" });
    if (r?.test) setTested(r.test.ok ? "Sent" : r.test.detail);
  };

  const addToSlack = async () => {
    const r = await act({ action: "start" });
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
      <Button variant="ghost" className="min-h-11 px-0 underline underline-offset-2 hover:bg-transparent" disabled={busy} onClick={() => void makeLink()}>Send a connect link</Button>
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

  if (!view.connected) {
    return (
      <SettingRow id="slack" label={LABEL} stack hint="Pick the channel in Slack. Each new story is posted there once.">
        <div className="space-y-4">
          <AddToSlackButton onClick={() => void addToSlack()} disabled={busy} />
          {error && <p id="slack-error" role="alert" className="text-sm text-destructive-ink">{error}</p>}
          {connectLinks}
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
        </div>
      </SettingRow>
    );
  }

  const where = view.channel || view.team ? connectedLine(view.channel, view.team) : `Connected · …${view.tail}`;
  const who = view.via === "link" ? "via connect link" : view.by ? `by ${view.by}` : null;
  const credit = who || view.at ? ` · ${[who, view.at ? day(view.at) : null].filter(Boolean).join(", ")}` : "";

  return (
    <div>
      <SettingRow id="slack" label={LABEL} hint={`${where}${credit}`}>
        <Switch aria-label={LABEL} checked={view.enabled} disabled={busy} onCheckedChange={(on) => void act({ action: "toggle", on })} />
      </SettingRow>
      <div className="space-y-4 pb-5">
        {view.offReason && !view.enabled && <InlineError message={`Switched off. ${view.offReason}. Connect it again with Change channel.`} />}
        {error && <InlineError message={error} />}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void test()}>Send a test</Button>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="ghost" className="min-h-11" disabled={busy}>Remove</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove Slack?</AlertDialogTitle>
                <AlertDialogDescription>New stories stop going to this channel.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => void act({ action: "remove" })} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Remove</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => void addToSlack()}>Change channel</Button>
          {tested && <p role="status" className="text-sm text-muted-foreground">{tested}</p>}
        </div>
        {connectLinks}
        {view.sends.length > 0 && (
          <ul aria-label="Recent Slack posts" className="divide-y divide-border rounded-xl border border-border">
            {view.sends.map((s) => (
              <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 px-4 py-3">
                <span className="truncate text-base">{s.headline}</span>
                <span className={s.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive-ink"}>{s.ok ? "Sent" : "Failed"}</span>
                <span className="col-span-2 text-sm text-muted-foreground">{when(s.at)}{!s.ok && s.detail ? ` · ${s.detail}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
