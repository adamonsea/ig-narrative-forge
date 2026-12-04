import { useState } from "react";
import { Button } from "@/components/ui/button";
import { InlineError } from "@/components/ui/editorial";
import { supabase } from "@/integrations/supabase/client";

const ARCHIVES = [
  { table: "waitlist", label: "Waitlist" },
  { table: "waitlist_responses", label: "Questionnaire answers" },
  { table: "image_bench_results", label: "Cartoon bench results" },
  { table: "ab_test_events", label: "Experiment events" },
] as const;

function toCsv(rows: Record<string, unknown>[]): string {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
}

// Read-only archive of retired admin areas. Data is never deleted.
export function AdminArchive() {
  const [busy, setBusy] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);

  const download = async (table: string) => {
    setBusy(table); setError(null);
    const { data, error: e } = await supabase.rpc("admin_archive_rows" as never, { p_table: table } as never);
    setBusy(null);
    if (e) { setError("Download failed. Try again."); return; }
    const rows = (data as unknown as Record<string, unknown>[]) ?? [];
    setCounts((c) => ({ ...c, [table]: rows.length }));
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${table}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-2">
      {error && <InlineError message={error} />}
      {ARCHIVES.map((x) => (
        <div key={x.table} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card p-4">
          <span className="text-base">{x.label}{counts[x.table] != null && <span className="text-sm text-muted-foreground"> · {n(counts[x.table] ?? 0)} rows</span>}</span>
          <Button variant="outline" disabled={busy !== null} onClick={() => download(x.table)}>Download</Button>
        </div>
      ))}
    </div>
  );
}
const n = (v: number) => v.toLocaleString("en-GB");
