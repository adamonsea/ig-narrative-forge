import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { InlineError, SaveIndicator, type SaveState } from "@/components/ui/editorial";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

interface Feed { id: string; name: string; slug: string; is_public: boolean; is_active: boolean }
interface Customer { user_id: string; email: string; plan: string; balance: number; spend_30d: number; mcp: boolean; billing_exempt: boolean; exempt_changed_by: string | null; exempt_changed_at: string | null; agencies: { name: string; role: string }[]; feeds: Feed[] }

const n = (v: number) => Number(v).toLocaleString("en-GB");
const day = (v: string) => new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// Money changes stay in the guarded agency/admin functions. Billing exempt is super admin only, checked on the server.
export function CustomersDirectory() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Customer[] | null>([]);
  const [error, setError] = useState<string | null>(null);
  const { isSuperAdmin } = useAuth();
  const [saving, setSaving] = useState<Record<string, SaveState>>({});

  const setExempt = async (userId: string, on: boolean) => {
    setSaving((s) => ({ ...s, [userId]: "saving" }));
    const { data, error: e } = await supabase.rpc("admin_set_billing_exempt" as never, { p_user: userId, p_exempt: on } as never);
    if (e || !data) { setSaving((s) => ({ ...s, [userId]: "not-saved" })); return; }
    const saved = data as unknown as Pick<Customer, "billing_exempt" | "exempt_changed_by" | "exempt_changed_at">;
    setRows((list) => list?.map((c) => (c.user_id === userId ? { ...c, ...saved } : c)) ?? list);
    setSaving((s) => ({ ...s, [userId]: "saved" }));
  };

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setRows([]); return; }
    setRows(null);
    const t = setTimeout(async () => {
      const { data, error: e } = await supabase.rpc("admin_customer_directory" as never, { p_query: term } as never);
      if (e) { setError("Search failed. Try again."); setRows([]); return; }
      setError(null); setRows((data as unknown as Customer[]) ?? []);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <section className="space-y-4">
      <Input aria-label="Search customers" placeholder="Email or feed" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 max-w-md" />
      {error && <InlineError message={error} />}
      {rows === null ? <Skeleton className="h-24 w-full rounded-xl" /> : rows.length === 0 && q.trim().length >= 2 ? (
        <p className="text-base text-muted-foreground">No match.</p>
      ) : rows.map((c) => (
        <article key={c.user_id} className="space-y-2 rounded-xl border bg-card p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <h3 className="truncate text-lg font-semibold">{c.email}</h3>
            <span className="text-sm text-muted-foreground">{c.plan}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            {n(c.balance)} credits · {n(c.spend_30d)} used in 30 days{c.mcp ? " · ChatGPT & Claude" : ""}
            {c.agencies.length > 0 && ` · ${c.agencies.map((a) => `${a.name} (${a.role})`).join(", ")}`}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {isSuperAdmin ? (
              <label className="flex min-h-11 items-center gap-3 text-base">
                <Switch checked={c.billing_exempt} disabled={saving[c.user_id] === "saving"} onCheckedChange={(on) => void setExempt(c.user_id, on)} />
                Billing exempt
              </label>
            ) : c.billing_exempt && <span className="text-base">Billing exempt</span>}
            {c.exempt_changed_at && <span className="text-sm text-muted-foreground">{c.exempt_changed_by}, {day(c.exempt_changed_at)}</span>}
            <SaveIndicator state={saving[c.user_id] ?? null} />
          </div>
          {saving[c.user_id] === "not-saved" && (
            <InlineError message="Couldn't change billing exempt." actionLabel="Try again" onAction={() => void setExempt(c.user_id, !c.billing_exempt)} />
          )}
          {c.feeds.length > 0 && (
            <ul className="space-y-1">
              {c.feeds.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-x-4 text-base">
                  <span className="min-w-0 truncate">{f.name}</span>
                  <a href={`/dashboard/topic/${f.slug}`} className="text-sm underline underline-offset-4">Desk</a>
                  {f.is_public && f.is_active && <a href={`/@${f.slug}`} target="_blank" rel="noopener noreferrer" className="text-sm underline underline-offset-4">Feed</a>}
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </section>
  );
}
