import { useCallback, useEffect, useMemo, useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineError } from "@/components/ui/editorial";
import { WorkspaceDrawer } from "@/components/workspace/WorkspaceDrawer";
import { agencyBilling, agencyRpc, downloadCsv, PAUSE_LABEL, type AgencyOverview, type LedgerRow } from "@/components/agency/agencyApi";
import { AGENCY_FEED_PRICE, AGENCY_INCLUDED_LABEL, AGENCY_PACKS, formatAgencyMoney } from "@/lib/agencyPricing";
import { creditValue } from "@/lib/agencyMargin";

const n = (v: number) => v.toLocaleString("en-GB");
const KIND: Record<string, string> = { topup: "Credits bought", allocate: "Given to feed", move_out: "Moved out", move_in: "Moved in", allowance: "Included credits", spend: "Used", reversal: "Refund", shortfall_flag: "Refund shortfall", note: "Note" };

export default function AgencyPage() {
  const [agencies, setAgencies] = useState<{ agency_id: string; name: string; role: string }[] | null>(null);
  const [agencyId, setAgencyId] = useState<string | null>(null);
  const [ov, setOv] = useState<AgencyOverview | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<null | "move" | "buy" | "team" | "ledger">(null);
  const [busy, setBusy] = useState(false);
  const [move, setMove] = useState({ from: "pot", to: "", credits: "" });
  const [invite, setInvite] = useState({ email: "", role: "staff" });
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const load = useCallback(async (id: string) => {
    try {
      setError(null);
      const [o, l] = await Promise.all([agencyRpc<AgencyOverview>("agency_overview", { p_agency: id }), agencyRpc<LedgerRow[]>("agency_ledger_page", { p_agency: id, p_limit: 200 })]);
      setOv(o); setLedger(l ?? []);
    } catch (e) { setError((e as Error).message); }
  }, []);

  useEffect(() => {
    agencyRpc<{ agency_id: string; name: string; role: string }[]>("my_agencies").then((list) => {
      setAgencies(list ?? []);
      const first = list?.[0]?.agency_id ?? null;
      setAgencyId(first);
      if (first) {
        // Coming back from Stripe: confirm the payment on the server, then reload.
        if (new URLSearchParams(window.location.search).get("checkout") === "success") {
          agencyBilling("check-subscription", { action: "agency_reconcile", agencyId: first }).finally(() => load(first));
        } else void load(first);
      }
    }, (e) => setError((e as Error).message));
  }, [load]);

  const feedName = useMemo(() => new Map((ov?.feeds ?? []).map((f) => [f.topic_id, f.client_name || f.name])), [ov]);
  const lastPaid = useMemo(() => {
    const row = ledger.find((l) => l.kind === "topup" && l.amount_paid);
    return row ? { amount: Number(row.amount_paid), credits: row.credits } : null;
  }, [ledger]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); if (agencyId) await load(agencyId); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const goTo = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true); setError(null);
    try { const r = await agencyBilling(action === "agency_reconcile" ? "check-subscription" : "create-checkout", { action, agencyId, ...extra }); if (r.url) window.location.href = r.url; }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const exportMonth = async () => {
    if (!agencyId || !ov) return;
    await run(async () => {
      const rows = await agencyRpc<{ topic_id: string; feed_name: string; client_name: string | null; spend_kind: string; credits: number }[]>("agency_spend_report", { p_agency: agencyId, p_month: `${month}-01` });
      const cur = ov.agency.currency;
      downloadCsv(`${ov.agency.name}-${month}.csv`, [
        ["Month", "Client", "Feed", "Used for", "Credits", `Value (${cur})`],
        ...(rows ?? []).map((r) => [month, r.client_name ?? "", r.feed_name, r.spend_kind, r.credits, creditValue(Number(r.credits), cur, lastPaid).toFixed(2)]),
      ]);
    });
  };

  if (agencies === null && !error) return <AppLayout><main className="mx-auto max-w-4xl space-y-4 px-4 py-6"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 w-full" /></main></AppLayout>;
  if (agencies && agencies.length === 0) return <AppLayout><main className="mx-auto max-w-4xl px-4 py-6"><p className="text-base text-muted-foreground">No agency account yet.</p></main></AppLayout>;

  const a = ov?.agency;
  const isAdmin = ov?.my_role === "admin";
  return (
    <AppLayout>
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-[32px] leading-tight">{a?.name ?? "Agency"}</h1>
          {agencies && agencies.length > 1 && (
            <select className="h-11 rounded-lg border bg-background px-3 text-base" value={agencyId ?? ""} onChange={(e) => { setAgencyId(e.target.value); void load(e.target.value); }}>
              {agencies.map((x) => <option key={x.agency_id} value={x.agency_id}>{x.name}</option>)}
            </select>
          )}
        </header>
        {error && <InlineError message={error} />}
        {a?.status === "hold" && <div role="status" className="rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-base">This account is on hold. New stories and pictures are paused. Live feeds stay up.{a.hold_message ? ` ${a.hold_message}` : ""}</div>}
        {!ov ? <Skeleton className="h-40 w-full" /> : (
          <>
            <section className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Credits to share</p><p className="text-2xl font-semibold">{n(a!.pot_balance)}</p></div>
              <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Feeds</p><p className="text-2xl font-semibold">{ov.feeds.filter((f) => !f.archived).length}</p></div>
              <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Plan</p><p className="text-base font-semibold">{a!.sub_status === "active" || a!.sub_status === "trialing" ? `${formatAgencyMoney(AGENCY_FEED_PRICE[a!.currency], a!.currency)} a feed a month` : a!.sub_status ? "Payment needed" : "Not started"}</p><p className="text-sm text-muted-foreground">{AGENCY_INCLUDED_LABEL} a feed</p></div>
            </section>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setDrawer("buy")} disabled={busy}>Buy credits</Button>
              <Button variant="outline" onClick={() => setDrawer("move")} disabled={busy}>Move credits</Button>
              {isAdmin && (a!.sub_status ? <Button variant="outline" onClick={() => goTo("agency_portal")} disabled={busy}>Card and invoices</Button> : <Button variant="outline" onClick={() => goTo("agency_subscribe")} disabled={busy}>Start plan</Button>)}
              {isAdmin && <Button variant="ghost" onClick={() => setDrawer("team")}>Team</Button>}
              <Button variant="ghost" onClick={() => setDrawer("ledger")}>Record</Button>
            </div>
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Feeds</h2>
                <div className="flex items-center gap-2">
                  <Input type="month" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-11 w-44" />
                  <Button variant="outline" onClick={exportMonth} disabled={busy}>Download</Button>
                </div>
              </div>
              {ov.feeds.length === 0 ? <p className="text-base text-muted-foreground">No feeds yet.</p> : ov.feeds.map((f) => (
                <div key={f.topic_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card p-4">
                  <div className="min-w-0">
                    <a href={`/dashboard/topic/${f.slug}`} className="block truncate text-base font-semibold hover:underline">{f.client_name || f.name}</a>
                    <p className="text-sm text-muted-foreground">{n(f.allowance)} included · {n(f.allocation)} given · {n(f.used_month)} used this month</p>
                    <p className="flex gap-4 text-sm">
                      <a href={`/dashboard/topic/${f.slug}`} className="underline underline-offset-4 hover:text-foreground">Desk</a>
                      {f.live && <a href={`/@${f.slug}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">Feed</a>}
                    </p>
                  </div>
                  <span className={`text-sm ${f.pause ? "text-destructive" : "text-pop"}`}>{f.pause ? PAUSE_LABEL[f.pause] : f.archived ? "Archived" : "Running"}</span>
                </div>
              ))}
            </section>
          </>
        )}

        <WorkspaceDrawer open={drawer === "buy"} onOpenChange={(o) => !o && setDrawer(null)} title="Buy credits">
          <div className="space-y-2">
            {a && AGENCY_PACKS.map((p) => (
              <button key={p.id} disabled={busy} onClick={() => goTo("agency_buy_pack", { packId: p.id })} className="flex min-h-11 w-full items-center justify-between rounded-xl border bg-card p-4 text-left hover:border-primary">
                <span className="text-base font-semibold">{n(p.credits)} credits</span>
                <span className="text-base">{formatAgencyMoney(p.price[a.currency], a.currency)}</span>
              </button>
            ))}
          </div>
        </WorkspaceDrawer>

        <WorkspaceDrawer open={drawer === "move"} onOpenChange={(o) => !o && setDrawer(null)} title="Move credits"
          footer={<Button disabled={busy || !move.to || !(Number(move.credits) > 0) || move.from === move.to} onClick={() => run(async () => {
            await agencyRpc("agency_allocate", { p_agency: agencyId, p_from_topic: move.from === "pot" ? null : move.from, p_to_topic: move.to === "pot" ? null : move.to, p_credits: Math.floor(Number(move.credits)) });
            setMove({ from: "pot", to: "", credits: "" }); setDrawer(null);
          })}>Move</Button>}>
          <div className="space-y-4">
            <label className="block text-sm">From
              <select className="mt-1 h-11 w-full rounded-lg border bg-background px-3 text-base" value={move.from} onChange={(e) => setMove({ ...move, from: e.target.value })}>
                <option value="pot">Credits to share ({n(a?.pot_balance ?? 0)})</option>
                {ov?.feeds.map((f) => <option key={f.topic_id} value={f.topic_id}>{f.client_name || f.name} ({n(f.allocation)})</option>)}
              </select>
            </label>
            <label className="block text-sm">To
              <select className="mt-1 h-11 w-full rounded-lg border bg-background px-3 text-base" value={move.to} onChange={(e) => setMove({ ...move, to: e.target.value })}>
                <option value="">Choose</option>
                <option value="pot">Credits to share</option>
                {ov?.feeds.map((f) => <option key={f.topic_id} value={f.topic_id}>{f.client_name || f.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">Credits
              <Input inputMode="numeric" className="mt-1 h-11" value={move.credits} onChange={(e) => setMove({ ...move, credits: e.target.value.replace(/\D/g, "") })} />
            </label>
          </div>
        </WorkspaceDrawer>

        <WorkspaceDrawer open={drawer === "team"} onOpenChange={(o) => !o && setDrawer(null)} title="Team"
          footer={<Button disabled={busy || !invite.email.includes("@")} onClick={() => run(async () => { await agencyRpc("agency_invite", { p_agency: agencyId, p_email: invite.email, p_role: invite.role }); setInvite({ email: "", role: "staff" }); })}>Invite</Button>}>
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input type="email" aria-label="Email" placeholder="Email" className="h-11" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
              <select aria-label="Role" className="h-11 rounded-lg border bg-background px-3 text-base" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })}>
                <option value="staff">Staff</option><option value="admin">Admin</option>
              </select>
            </div>
            {ov?.members.map((m) => (
              <div key={m.user_id} className="flex items-center justify-between gap-2 text-base">
                <span className="truncate">{m.email ?? m.user_id} · {m.role === "admin" ? "Admin" : "Staff"}</span>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => agencyRpc("agency_remove_member", { p_agency: agencyId, p_user: m.user_id }))}>Remove</Button>
              </div>
            ))}
            {ov?.invites.map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-2 text-base text-muted-foreground">
                <span className="truncate">{i.email} · invited</span>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => agencyRpc("agency_cancel_invite", { p_invite: i.id }))}>Cancel</Button>
              </div>
            ))}
          </div>
        </WorkspaceDrawer>

        <WorkspaceDrawer open={drawer === "ledger"} onOpenChange={(o) => !o && setDrawer(null)} title="Record" size="xl">
          <div className="space-y-1 text-sm">
            {ledger.map((l) => (
              <div key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b py-2">
                <span className="min-w-0 truncate">{new Date(l.created_at).toLocaleDateString("en-GB")} · {KIND[l.kind] ?? l.kind}{l.topic_id ? ` · ${feedName.get(l.topic_id) ?? "Feed"}` : ""}{l.spend_kind ? ` · ${l.spend_kind}` : ""}{l.note ? ` · ${l.note}` : ""}</span>
                <span className="text-right tabular-nums">{l.credits > 0 ? "+" : ""}{n(l.credits)}{l.pot_after !== null && !l.topic_id ? ` · ${n(l.pot_after)} left` : l.feed_after !== null && l.topic_id ? ` · ${n((l.feed_after ?? 0) + (l.allowance_after ?? 0))} left` : ""}</span>
              </div>
            ))}
          </div>
        </WorkspaceDrawer>
      </main>
    </AppLayout>
  );
}
