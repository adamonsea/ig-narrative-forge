import { supabase } from "@/integrations/supabase/client";

// Thin client for the guarded agency RPCs and the billing actions (no balance writes here).
export async function agencyRpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (supabase.rpc as any)(fn, args);
  if (error) throw new Error(/permission denied|not allowed/i.test(error.message ?? "") ? "You don't have access to this." : error.message || "Something went wrong");
  return data as T;
}

export async function agencyBilling(fnName: "create-checkout" | "check-subscription", body: Record<string, unknown>): Promise<{ url?: string; error?: string } & Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke(fnName, { body: { ...body, returnUrl: window.location.origin } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx ? await ctx.json().then((j: { error?: string }) => j.error).catch(() => null) : null;
    throw new Error(msg || error.message);
  }
  return data;
}

export interface AgencyFeedRow { topic_id: string; name: string; slug: string; client_name: string | null; allowance: number; allocation: number; archived: boolean; live?: boolean; pause: string | null; used_month: number }
export interface AgencyOverview {
  agency: { id: string; name: string; currency: "GBP" | "SEK"; status: string; hold_message: string | null; pot_balance: number; sub_status: string | null; sub_quantity: number | null; sub_period_end: string | null };
  my_role: "admin" | "staff" | null;
  feeds: AgencyFeedRow[];
  members: { user_id: string; role: string; email: string | null }[];
  invites: { id: string; email: string; role: string }[];
  alerts: { level: string; topic_id: string | null; message: string; created_at: string }[];
}
export interface LedgerRow { id: string; topic_id: string | null; kind: string; credits: number; pot_after: number | null; feed_after: number | null; allowance_after: number | null; source: string | null; spend_kind: string | null; amount_paid: number | null; currency: string | null; invoice_ref: string | null; note: string | null; created_at: string }

export const PAUSE_LABEL: Record<string, string> = {
  agency_empty: "Out of credits",
  agency_hold: "On hold",
  agency_unpaid: "Card payment failed",
};

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
