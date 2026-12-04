import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineError } from "@/components/ui/editorial";
import { WorkspaceDrawer } from "@/components/workspace/WorkspaceDrawer";
import { supabase } from "@/integrations/supabase/client";
import { agencyRpc } from "@/components/agency/agencyApi";
import { monthlyMargin, type Overhead } from "@/lib/agencyMargin";
import type { AgencyCurrency } from "@/lib/agencyPricing";

interface AdminAgency { id: string; name: string; currency: AgencyCurrency; status: string; hold_message: string | null; is_test: boolean; pot: number; sub_status: string | null; sub_quantity: number | null; feeds: number; allocated: number; spent_month: number; paid_month: number; warnings: number; shortfalls: number }
interface OverheadRow extends Overhead { id: string; service: string; notes: string | null; updated_at: string }
interface Overview { agencies: AdminAgency[]; overheads: OverheadRow[]; provider_usd_month: number }

const n = (v: number) => Number(v).toLocaleString("en-GB");
const gbp = (v: number) => `£${v.toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;

export default function AgencyAdminPage({ embedded = false }: { embedded?: boolean } = {}) {
  const Shell = embedded ? EmbeddedShell : AppLayout;
  const [ov, setOv] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<AdminAgency | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", currency: "GBP", email: "", test: true });
  const [topup, setTopup] = useState({ credits: "", amount: "", invoice: "", date: new Date().toISOString().slice(0, 10), note: "" });
  const [hold, setHold] = useState("");
  const [attach, setAttach] = useState({ slug: "", client: "" });
  const [oh, setOh] = useState<Record<string, OverheadRow>>({});

  const load = useCallback(async () => {
    try { setError(null); const v = await agencyRpc<Overview>("admin_agencies_overview"); setOv(v); setOh(Object.fromEntries((v.overheads ?? []).map((o) => [o.id, o]))); }
    catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const m = ov ? monthlyMargin({
    payments: ov.agencies.map((a) => ({ amount: Number(a.paid_month), currency: a.currency })),
    providerUsd: Number(ov.provider_usd_month),
    overheads: ov.overheads,
  }) : null;

  return (
    <Shell>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <header className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Agencies</h1>
          <Button onClick={() => setCreating(true)}>Add agency</Button>
        </header>
        {error && <InlineError message={error} />}
        {!ov ? <Skeleton className="h-48 w-full" /> : (
          <>
            {m && (
              <p className="rounded-xl border bg-card p-4 text-base">
                This month: {gbp(m.revenue)} in · {gbp(m.fees)} card fees · {gbp(m.provider)} providers · {gbp(m.overheads)} overheads · <strong>{gbp(m.margin)} margin{m.pct !== null ? ` (${Math.round(m.pct * 100)}%)` : ""}</strong>
              </p>
            )}
            <section className="space-y-2">
              {ov.agencies.map((a) => (
                <button key={a.id} onClick={() => { setOpen(a); setHold(a.hold_message ?? ""); }} className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary">
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold">{a.name}{a.is_test ? " · test" : ""}</span>
                    <span className="text-sm text-muted-foreground">{n(a.pot)} to share · {n(a.allocated)} given · {n(a.spent_month)} used this month · {a.feeds} feeds · {a.currency}</span>
                  </span>
                  <span className={`text-sm ${a.status === "hold" || a.shortfalls ? "text-destructive" : a.warnings ? "text-attention" : "text-pop"}`}>
                    {a.status === "hold" ? "On hold" : a.shortfalls ? "Refund shortfall" : a.warnings ? `${a.warnings} warnings` : a.sub_status ?? "No plan"}
                  </span>
                </button>
              ))}
            </section>
            <section className="space-y-2">
              <h2 className="text-lg font-semibold">Overheads</h2>
              {ov.overheads.map((o) => {
                const row = oh[o.id] ?? o;
                const set = (k: keyof OverheadRow, v: string) => setOh({ ...oh, [o.id]: { ...row, [k]: v } as OverheadRow });
                return (
                  <div key={o.id} className="grid grid-cols-2 gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[1fr_7rem_5rem_5rem_2fr_auto]">
                    <Input aria-label="Service" value={row.service} onChange={(e) => set("service", e.target.value)} />
                    <Input aria-label="Monthly cost" inputMode="decimal" value={String(row.monthly_cost)} onChange={(e) => set("monthly_cost", e.target.value)} />
                    <Input aria-label="Currency" value={row.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
                    <Input aria-label="Share %" inputMode="decimal" value={String(row.curatr_share_pct)} onChange={(e) => set("curatr_share_pct", e.target.value)} />
                    <Input aria-label="Notes" value={row.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
                    <Button variant="outline" disabled={busy} onClick={() => run(() => agencyRpc("admin_save_overhead", { p_id: o.id, p_service: row.service, p_cost: Number(row.monthly_cost), p_currency: row.currency, p_share: Number(row.curatr_share_pct), p_notes: row.notes }))}>Save</Button>
                  </div>
                );
              })}
              <Button variant="ghost" disabled={busy} onClick={() => run(() => agencyRpc("admin_save_overhead", { p_id: null, p_service: "New service", p_cost: 0, p_currency: "USD", p_share: 100, p_notes: null }))}>Add line</Button>
            </section>
          </>
        )}

        <WorkspaceDrawer open={creating} onOpenChange={setCreating} title="Add agency"
          footer={<Button disabled={busy || !form.name.trim()} onClick={() => run(async () => { await agencyRpc("agency_create", { p_name: form.name, p_currency: form.currency, p_admin_email: form.email, p_is_test: form.test }); setCreating(false); setForm({ name: "", currency: "GBP", email: "", test: true }); })}>Add</Button>}>
          <div className="space-y-4">
            <Input aria-label="Name" placeholder="Name" className="h-11" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <select aria-label="Currency" className="h-11 w-full rounded-lg border bg-background px-3 text-base" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              <option value="GBP">GBP</option><option value="SEK">SEK</option>
            </select>
            <Input aria-label="Agency admin email" type="email" placeholder="Agency admin email" className="h-11" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <label className="flex items-center gap-2 text-base"><input type="checkbox" checked={form.test} onChange={(e) => setForm({ ...form, test: e.target.checked })} /> Test agency</label>
          </div>
        </WorkspaceDrawer>

        <WorkspaceDrawer open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open?.name ?? ""}>
          {open && (
            <div className="space-y-6">
              <section className="space-y-2">
                <h3 className="text-lg font-semibold">Invoice top-up</h3>
                <div className="grid grid-cols-2 gap-2">
                  <Input aria-label="Credits" placeholder="Credits" inputMode="numeric" value={topup.credits} onChange={(e) => setTopup({ ...topup, credits: e.target.value.replace(/\D/g, "") })} />
                  <Input aria-label={`Amount paid (${open.currency})`} placeholder={`Paid (${open.currency})`} inputMode="decimal" value={topup.amount} onChange={(e) => setTopup({ ...topup, amount: e.target.value })} />
                  <Input aria-label="Invoice" placeholder="Invoice" value={topup.invoice} onChange={(e) => setTopup({ ...topup, invoice: e.target.value })} />
                  <Input aria-label="Date" type="date" value={topup.date} onChange={(e) => setTopup({ ...topup, date: e.target.value })} />
                </div>
                <Input aria-label="Note" placeholder="Note" value={topup.note} onChange={(e) => setTopup({ ...topup, note: e.target.value })} />
                <Button disabled={busy || !(Number(topup.credits) > 0) || !topup.invoice.trim()} onClick={() => run(async () => {
                  await agencyRpc("agency_credit_topup", { p_agency: open.id, p_credits: Number(topup.credits), p_source: "invoice", p_ref: `invoice:${open.id}:${topup.invoice.trim()}`, p_amount_paid: topup.amount ? Number(topup.amount) : null, p_currency: open.currency, p_stripe_ref: null, p_invoice_ref: topup.invoice.trim(), p_note: [topup.date, topup.note].filter(Boolean).join(" · ") });
                  setTopup({ credits: "", amount: "", invoice: "", date: new Date().toISOString().slice(0, 10), note: "" });
                })}>Add credits</Button>
              </section>
              <section className="space-y-2">
                <h3 className="text-lg font-semibold">Hold</h3>
                <Input aria-label="Message to the agency" placeholder="Message to the agency" value={hold} onChange={(e) => setHold(e.target.value)} />
                <Button variant={open.status === "hold" ? "outline" : "destructive"} disabled={busy} onClick={() => run(async () => { await agencyRpc("agency_set_hold", { p_agency: open.id, p_hold: open.status !== "hold", p_message: hold || null }); setOpen(null); })}>{open.status === "hold" ? "Lift hold" : "Put on hold"}</Button>
              </section>
              <section className="space-y-2">
                <h3 className="text-lg font-semibold">Add a feed</h3>
                <Input aria-label="Feed handle" placeholder="Feed handle" value={attach.slug} onChange={(e) => setAttach({ ...attach, slug: e.target.value })} />
                <Input aria-label="Client name" placeholder="Client name" value={attach.client} onChange={(e) => setAttach({ ...attach, client: e.target.value })} />
                <Button variant="outline" disabled={busy || !attach.slug.trim()} onClick={() => run(async () => {
                  const { data } = await supabase.from("topics").select("id").eq("slug", attach.slug.trim().replace(/^@/, "")).maybeSingle();
                  if (!data) throw new Error("No feed with that handle.");
                  await agencyRpc("agency_attach_feed", { p_topic: data.id, p_agency: open.id, p_client_name: attach.client || null });
                  setAttach({ slug: "", client: "" });
                })}>Add feed</Button>
              </section>
            </div>
          )}
        </WorkspaceDrawer>
      </main>
    </Shell>
  );
}

function EmbeddedShell({ children }: { children: React.ReactNode }) { return <>{children}</>; }
