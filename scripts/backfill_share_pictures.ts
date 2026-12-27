/**
 * One-off: a JPG copy for published stories of the last 30 days that have a picture of ours but no copy.
 * Uses the same helper as every live route (no picture is redrawn). Safe to run again: it only fills gaps.
 * Run: bun scripts/backfill_share_pictures.ts [days]
 */
import { createClient } from "@supabase/supabase-js";
import { ensureShareCopy, isPublisherCopy, storedFile } from "../supabase/functions/_shared/sharePicture.ts";

const url = process.env["SUPABASE_URL"]!, key = process.env["SUPABASE_SERVICE_ROLE_KEY"]!;
const db = createClient(url, key, { auth: { persistSession: false } });
const days = Number(process.argv[2] ?? 30);
const since = new Date(Date.now() - days * 86_400_000).toISOString();
const out = { done: 0, skipped: 0, failed: 0, failures: [] as string[] };

let from = 0;
const rows: any[] = [];
for (;;) {
  const { data, error } = await db.from("stories")
    .select("id, cover_illustration_url, cover_share_url, published_at, created_at")
    .eq("is_published", true).not("cover_illustration_url", "is", null).is("cover_share_url", null)
    .or(`published_at.gte.${since},and(published_at.is.null,created_at.gte.${since})`)
    .order("id").range(from, from + 499);
  if (error) throw error;
  rows.push(...(data ?? []));
  if ((data ?? []).length < 500) break;
  from += 500;
}
console.log(`found ${rows.length} without a copy`);
for (let i = 0; i < rows.length; i += 4) {
  await Promise.all(rows.slice(i, i + 4).map(async (s) => {
    if (!storedFile(s.cover_illustration_url, url) || isPublisherCopy(s.cover_illustration_url)) { out.skipped++; return; }
    const copy = await ensureShareCopy(db, url, s).catch(() => null);
    if (copy) out.done++; else { out.failed++; out.failures.push(`${s.id} ${s.cover_illustration_url}`); }
  }));
  if (i % 100 === 0) console.log(`${i + 4}/${rows.length}`, JSON.stringify({ done: out.done, skipped: out.skipped, failed: out.failed }));
  await new Promise((r) => setTimeout(r, 150));
}
console.log("RESULT", JSON.stringify(out, null, 1));
