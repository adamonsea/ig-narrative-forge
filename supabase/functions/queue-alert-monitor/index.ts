import { requireSystemOrAdmin } from '../_shared/auth.ts';
// access: sweep — scheduled whole-system job; names no feed, so it acts on every feed by its own rules.
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { OWNER_ALERT_EMAIL, ownerTestAlert } from '../_shared/ownerEmail.ts';
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { pushTrouble } from "../_shared/pushRules.ts";
import { EMAIL_FAILED_MESSAGE, emailAlertLines } from "../_shared/emailSendRules.ts";
import { SLACK_FAILED_MESSAGE, slackAlertLines } from "../_shared/slackRules.ts";
import { SHARE_RENDER_MESSAGE, shareRenderAlertLine } from "../_shared/sharePicture.ts";
import { Resend } from "npm:resend@4.0.0";
import { capacityWarnings, firecrawlUsedToday, isBlockedReason } from "../_shared/capacityWarnings.ts";
import { isReaderFault } from "../_shared/eventSourceFailures.ts";
import { balanceAlert, fallbackAlert, fetchDeepseekBalance, ladderAlerts, spendAlerts, spendBreakdown, testSpendLine, type FallbackRow, type LadderItemsRow, type LadderRungRow, type SpendAlert, type SpendRow } from "../_shared/aiSpend.ts";
import { quotaAlert, quotaDayStart, quotaLine } from "../_shared/socialSources.ts";
import { blueskyLine } from "../_shared/blueskySources.ts";
import { ESCALATION_ALERT } from "../_shared/modelLadder.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const OWNER_EMAIL = OWNER_ALERT_EMAIL;
// A job is "stuck" if it has been processing longer than this
const STUCK_PROCESSING_MINUTES = 15;
// A job is "stalled" if pending / retrying for longer than this without moving
const STALLED_PENDING_MINUTES = 45;
// Don't re-notify the same alert key more often than this
const DEDUP_WINDOW_HOURS = 6;

interface QueueJob {
  id: string;
  status: string;
  attempts: number;
  max_attempts: number;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  slidetype: string | null;
  article_id: string | null;
  topic_article_id: string | null;
  ai_provider: string | null;
  result_data: any;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function classify(job: QueueJob): { category: string; ageMinutes: number } {
  const now = Date.now();
  if (job.status === "failed" && (job.attempts || 0) >= (job.max_attempts || 3)) {
    const t = job.completed_at || job.started_at || job.created_at;
    return { category: "repeatedly_failed", ageMinutes: Math.round((now - Date.parse(t)) / 60000) };
  }
  if (job.status === "processing" && job.started_at) {
    const mins = (now - Date.parse(job.started_at)) / 60000;
    if (mins >= STUCK_PROCESSING_MINUTES) {
      return { category: "stuck_processing", ageMinutes: Math.round(mins) };
    }
  }
  if (job.status === "pending" && job.attempts >= 1) {
    const t = job.started_at || job.created_at;
    const mins = (now - Date.parse(t)) / 60000;
    if (mins >= STALLED_PENDING_MINUTES) {
      return { category: "stalled_pending", ageMinutes: Math.round(mins) };
    }
  }
  return { category: "", ageMinutes: 0 };
}

// Feed health: one email per red incident (feed_health.emailed_at is cleared when a feed turns red).
async function emailRedFeeds(supabase: any, resendApiKey: string | undefined) {
  try {
    const { data } = await supabase.from("feed_health").select("topic_id, reason, red_since, topics(name)")
      .eq("status", "red").is("emailed_at", null);
    if (!data?.length || !resendApiKey) return;
    const resend = new Resend(resendApiKey);
    for (const row of data) {
      const name = escapeHtml(row.topics?.name ?? "A feed");
      const reason = escapeHtml(row.reason ?? "Needs attention");
      await resend.emails.send({
        from: "Curatr <noreply@curatr.pro>", to: [OWNER_EMAIL],
        subject: `Feed red: ${row.topics?.name ?? "feed"} — ${row.reason ?? ""}`,
        html: `<p><strong>${name}</strong> turned red.</p><p>${reason}</p><p><a href="https://curatr.pro/admin">Admin → Health</a></p>`,
      });
      await supabase.from("feed_health").update({ emailed_at: new Date().toISOString() }).eq("topic_id", row.topic_id);
    }
  } catch (e) { console.error("feed health email failed", e); }
}

// Early capacity warnings (Firecrawl cap, blocked sources, missed gathers, backlog age).
// One email per warning kind+level per 24h, so a rising level re-alerts once.
async function checkCapacity(supabase: any, resendApiKey: string | undefined) {
  try {
    const now = Date.now();
    const today = new Date().toISOString().split("T")[0];
    const [fc, srcs, topics, oldest, evs] = await Promise.all([
      firecrawlUsedToday(supabase),
      supabase.from("content_sources").select("consecutive_failures,last_failure_reason").eq("is_active", true).not("topic_id", "is", null),
      supabase.from("topics").select("id, topic_automation_settings(is_active,next_run_at)").eq("is_active", true).eq("is_archived", false),
      supabase.from("content_generation_queue").select("created_at").eq("status", "pending").order("created_at", { ascending: true }).limit(1),
      supabase.from("event_sources").select("last_error").eq("is_active", true).not("last_error", "is", null).gte("last_checked_at", new Date(now - 24 * 3600 * 1000).toISOString()),
    ]);
    const sources = (srcs.data ?? []) as any[];
    const overdue: number[] = [];
    for (const t of (topics.data ?? []) as any[]) {
      const s = Array.isArray(t.topic_automation_settings) ? t.topic_automation_settings[0] : t.topic_automation_settings;
      if (!s?.is_active || !s.next_run_at) continue;
      const late = (now - Date.parse(s.next_run_at)) / 60000;
      if (late > 0) overdue.push(late);
    }
    const oldestAt = oldest.data?.[0]?.created_at;
    const warnings = capacityWarnings({
      firecrawlUsedToday: fc,
      activeSources: sources.length,
      blockedSources: sources.filter((r) => (r.consecutive_failures ?? 0) >= 2 && isBlockedReason(r.last_failure_reason)).length,
      overdueFeedMinutes: overdue,
      oldestWaitingJobMinutes: { "Story writing": oldestAt ? (now - Date.parse(oldestAt)) / 60000 : null },
      readerFaultSources: ((evs.data ?? []) as any[]).filter((r) => isReaderFault(r.last_error)).length,
    });
    if (!warnings.length) return warnings;
    const cutoff = new Date(now - 24 * 3600 * 1000).toISOString();
    const keys = warnings.map((w) => `capacity:${w.key}`);
    const { data: recent } = await supabase.from("queue_alert_log").select("alert_key").in("alert_key", keys).gte("last_notified_at", cutoff);
    const seen = new Set((recent ?? []).map((r: any) => r.alert_key));
    const fresh = warnings.filter((w) => !seen.has(`capacity:${w.key}`));
    if (!fresh.length) return warnings;
    if (resendApiKey) {
      const items = fresh.map((w) => `<li><strong>${escapeHtml(w.title)}</strong> (${w.level})<br>${escapeHtml(w.detail)}</li>`).join("");
      await new Resend(resendApiKey).emails.send({
        from: "Curatr <noreply@curatr.pro>", to: [OWNER_EMAIL],
        subject: `Capacity early warning: ${fresh[0]!.title}${fresh.length > 1 ? ` (+${fresh.length - 1})` : ""}`,
        html: `<p>These are early warnings, sent with headroom before a limit is reached.</p><ul>${items}</ul>`,
      });
    }
    const stamp = new Date().toISOString();
    await supabase.from("queue_alert_log").upsert(fresh.map((w) => ({ alert_key: `capacity:${w.key}`, last_notified_at: stamp })), { onConflict: "alert_key" });
    return warnings;
  } catch (e) { console.error("capacity check failed", e); return []; }
}

// Daily AI spend check, from our own api_usage records: once a day after 07:00 London, about the day before.
// Emails only when a rule fires (a job 50%+ above its 7-day average, the month heading over 80% of the limit, refused calls).
const londonDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
const fallbackRows = async (supabase: any): Promise<FallbackRow[]> => {
  const { data, error } = await supabase.rpc("ai_fallbacks_daily", { p_days: 3 });
  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => ({ day: String(r.day), job: r.job, reason: r.reason, calls: Number(r.calls) }));
};

/**
 * Every run: read the DeepSeek balance, refresh the per-provider daily table, and email straight away
 * (once a day at most) when calls are falling back because DeepSeek has run out.
 */
async function watchDeepseek(supabase: any, resendApiKey: string | undefined) {
  try {
    const balance = await fetchDeepseekBalance(Deno.env.get("DEEPSEEK_API_KEY"));
    if (balance.error) console.warn("DeepSeek balance not read:", balance.error);
    const { error } = await supabase.rpc("refresh_ai_provider_daily", { p_deepseek_balance: balance.usd });
    if (error) throw error;
    const today = londonDay(new Date());
    const alert = fallbackAlert(await fallbackRows(supabase), today);
    let emailed = false;
    if (alert?.urgent && resendApiKey) {
      const key = `deepseek-urgent:${today}`;
      const { data: done } = await supabase.from("queue_alert_log").select("alert_key").eq("alert_key", key).limit(1);
      if (!done?.length) {
        await new Resend(resendApiKey).emails.send({
          from: "Curatr <noreply@curatr.pro>", to: [OWNER_EMAIL],
          subject: "Urgent: DeepSeek has run out, story writing is on Lovable credits",
          html: `<p><strong>${escapeHtml(alert.title)}</strong><br>${escapeHtml(alert.detail)}</p><p>DeepSeek balance: ${balance.usd == null ? "not read" : `$${balance.usd.toFixed(2)}`}. Top up at platform.deepseek.com.</p>`,
        });
        await supabase.from("queue_alert_log").upsert([{ alert_key: key, last_notified_at: new Date().toISOString() }], { onConflict: "alert_key" });
        emailed = true;
      }
    }
    return { balanceUsd: balance.usd, balanceError: balance.error ?? null, fallbackToday: alert, emailed };
  } catch (e) { console.error("DeepSeek watch failed", e); return null; }
}

async function checkAiSpend(supabase: any, resendApiKey: string | undefined, deepseekUsd: number | null = null) {
  try {
    const london = londonDay;
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hour12: false }).format(new Date()));
    if (hour < 7) return null;
    const day = london(new Date(Date.now() - 24 * 3600 * 1000));
    const key = `ai-spend:${day}`;
    const { data: done } = await supabase.from("queue_alert_log").select("alert_key").eq("alert_key", key).limit(1);
    if (done?.length) return null;
    const { data, error } = await supabase.rpc("ai_spend_daily", { p_days: 9 });
    if (error) throw error;
    const rows: SpendRow[] = ((data ?? []) as any[]).map((r) => ({
      day: String(r.day), job: r.job, provider: r.provider, model: r.model,
      calls: Number(r.calls), refused: Number(r.refused), failed: Number(r.failed), credits: Number(r.credits), usd: Number(r.usd),
    }));
    // The model ladder: how many items climbed to a dearer model, and cost by job and rung.
    const [{ data: itemData }, { data: rungData }] = await Promise.all([supabase.rpc("ai_ladder_items_daily", { p_days: 9 }), supabase.rpc("ai_ladder_daily", { p_days: 2 })]);
    const ladderItems: LadderItemsRow[] = ((itemData ?? []) as any[]).map((r) => ({ day: String(r.day), job: r.job, items: Number(r.items), climbed: Number(r.climbed), flagged: Number(r.flagged) }));
    const rungs: LadderRungRow[] = ((rungData ?? []) as any[]).filter((r) => String(r.day) === day).map((r) => ({
      day: String(r.day), job: r.job, rung: Number(r.rung), model: r.model, calls: Number(r.calls), credits: Number(r.credits), passed: Number(r.passed),
      failed: Number(r.failed), flagged: Number(r.flagged), errors: Number(r.errors), samples: Number(r.samples), mismatches: Number(r.mismatches),
    })).sort((a, b) => a.job.localeCompare(b.job) || a.rung - b.rung);
    // Our own test and replay runs: left out of the figures above, shown on their own line.
    const { data: testData } = await supabase.rpc("ai_test_spend_daily", { p_days: 2 });
    const tests = testSpendLine(((testData ?? []) as any[]).map((r) => ({ day: String(r.day), calls: Number(r.calls), credits: Number(r.credits), usd: Number(r.usd) })), day);
    // YouTube Data API: free, but capped per day (Pacific Time). Calls and quota units so far in the current quota day.
    const { data: ytData } = await supabase.from("api_usage").select("quota_units").eq("service_name", "youtube").eq("is_test", false)
      .gte("created_at", new Date(quotaDayStart(Date.now())).toISOString()).limit(20000);
    const ytCalls = (ytData ?? []).length;
    const ytUnits = ((ytData ?? []) as any[]).reduce((n, r) => n + (Number(r.quota_units) || 0), 0);
    // Bluesky public API: free and needs no key; calls in the last 24 hours, so use stays visible.
    const { count: bskyCount } = await supabase.from("api_usage").select("id", { count: "exact", head: true }).eq("service_name", "bluesky").eq("is_test", false)
      .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
    const bskyCalls = bskyCount ?? 0;
    const [y, m] = london(new Date()).split("-").map(Number);
    const alerts = [
      balanceAlert(deepseekUsd),
      quotaAlert(ytUnits),
      fallbackAlert(await fallbackRows(supabase), day),
      ...spendAlerts(rows, day, new Date(Date.UTC(y!, m!, 0)).getUTCDate()),
      ...ladderAlerts(ladderItems, day, ESCALATION_ALERT),
    ].filter((a): a is SpendAlert => !!a).sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent));
    if (alerts.length && resendApiKey) {
      const items = alerts.map((a) => `<li><strong>${escapeHtml(a.title)}</strong><br>${escapeHtml(a.detail)}</li>`).join("");
      const lines = spendBreakdown(rows, day).map((b) =>
        `<tr><td>${escapeHtml(b.job)}</td><td>${escapeHtml(b.provider)}</td><td>${escapeHtml(b.model)}</td><td align="right">${b.calls}</td><td align="right">${b.credits ? b.credits.toFixed(1) : b.usd ? `$${b.usd.toFixed(2)}` : "0"}</td><td align="right">${b.refused || ""}</td></tr>`).join("");
      const rungLines = rungs.map((r) =>
        `<tr><td>${escapeHtml(r.job)}</td><td align="right">${r.rung + 1}</td><td>${escapeHtml(r.model)}</td><td align="right">${r.calls}</td><td align="right">${r.credits ? r.credits.toFixed(2) : "0"}</td><td align="right">${r.passed}</td><td align="right">${r.failed + r.flagged + r.mismatches}</td><td align="right">${r.samples || ""}</td></tr>`).join("");
      await new Resend(resendApiKey).emails.send({
        from: "Curatr <noreply@curatr.pro>", to: [OWNER_EMAIL],
        subject: `${alerts[0]!.urgent ? "Urgent: " : "AI spend check: "}${alerts[0]!.title}${alerts.length > 1 ? ` (+${alerts.length - 1})` : ""}`,
        html: `<p>AI use on ${day}, from Curatr's own records.${deepseekUsd == null ? "" : ` DeepSeek balance now: $${deepseekUsd.toFixed(2)}.`}</p>${ytCalls ? `<p>${escapeHtml(quotaLine(ytCalls, ytUnits))}</p>` : ""}${bskyCalls ? `<p>${escapeHtml(blueskyLine(bskyCalls))}</p>` : ""}<ul>${items}</ul><table cellpadding="6" style="border-collapse:collapse"><tr><th align="left">Job</th><th align="left">Provider</th><th align="left">Model</th><th align="right">Calls</th><th align="right">Spend</th><th align="right">Refused</th></tr>${lines}</table>${tests ? `<p>${escapeHtml(tests)}</p>` : ""}${rungLines ? `<p>By rung (cheapest first):</p><table cellpadding="6" style="border-collapse:collapse"><tr><th align="left">Job</th><th align="right">Rung</th><th align="left">Model</th><th align="right">Calls</th><th align="right">Credits</th><th align="right">Passed</th><th align="right">Failed</th><th align="right">Check reads</th></tr>${rungLines}</table>` : ""}`,
      });
    }
    await supabase.from("queue_alert_log").upsert([{ alert_key: key, last_notified_at: new Date().toISOString() }], { onConflict: "alert_key" });
    return { day, alerts, rungs, tests, youtube: { calls: ytCalls, units: ytUnits }, bluesky: { calls: bskyCalls } };
  } catch (e) { console.error("AI spend check failed", e); return null; }
}

// Reader notifications: one email a day at most when a run delivered nothing, mostly failed, or never finished.
async function checkPush(supabase: any, resendApiKey: string | undefined) {
  try {
    const key = `push:${londonDay(new Date())}`;
    const { data: done } = await supabase.from("queue_alert_log").select("alert_key").eq("alert_key", key).limit(1);
    if (done?.length) return null;
    const { data, error } = await supabase.from("push_sends")
      .select("devices, delivered, failed, statuses, notification_type, claimed_at, finished_at, topics(name)")
      .gte("claimed_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
    if (error) throw error;
    const { failed, stuck } = pushTrouble((data ?? []) as any[], Date.now());
    // Failed email sends logged by the roundup job in the same 24 hours.
    const { data: emailRows } = await supabase.from("system_logs").select("context")
      .eq("level", "error").eq("function_name", "automated-roundup-notifier").eq("message", EMAIL_FAILED_MESSAGE)
      .gte("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString()).limit(200);
    const emailLines = emailAlertLines((emailRows ?? []) as any[]);
    // Failed Slack posts in the same 24 hours.
    const { data: slackRows } = await supabase.from("system_logs").select("context")
      .eq("level", "error").eq("function_name", "slack-send").eq("message", SLACK_FAILED_MESSAGE)
      .gte("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString()).limit(200);
    const slackLines = slackAlertLines((slackRows ?? []) as any[]);
    // JPG copies made by storage's own conversion this calendar month, against Supabase's included allowance.
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
    const { count: renderCount } = await supabase.from("system_logs").select("id", { count: "exact", head: true })
      .eq("function_name", "share-copy").eq("message", SHARE_RENDER_MESSAGE).gte("created_at", monthStart);
    const renderLine = shareRenderAlertLine(renderCount ?? 0);
    if (!failed.length && !stuck.length && !emailLines.length && !slackLines.length && !renderLine) return null;
    const line = (r: any, what: string) => `<li>${escapeHtml(String(r.topics?.name ?? "A feed"))}, ${escapeHtml(String(r.notification_type))}: ${what}</li>`;
    const items = [
      ...failed.map((r: any) => line(r, `${r.delivered} of ${r.devices} delivered. Answers: ${escapeHtml(JSON.stringify(r.statuses ?? {}))}`)),
      ...stuck.map((r: any) => line(r, `started ${escapeHtml(String(r.claimed_at))} and never finished`)),
    ].join("");
    const emailItems = emailLines.map((l) => `<li>${escapeHtml(l)}</li>`).join("");
    const slackItems = slackLines.map((l) => `<li>${escapeHtml(l)}</li>`).join("");
    if (resendApiKey) {
      await new Resend(resendApiKey).emails.send({
        from: "Curatr <noreply@curatr.pro>", to: [OWNER_EMAIL],
        subject: failed.length + stuck.length + emailLines.length + slackLines.length ? `Reader emails or notifications not arriving (${failed.length + stuck.length + emailLines.length + slackLines.length})` : 'JPG copies: storage allowance nearly used',
        html: `${emailItems ? `<p>These email sends failed in the last 24 hours. Nobody received them.</p><ul>${emailItems}</ul>` : ""}${slackItems ? `<p>These Slack posts failed in the last 24 hours.</p><ul>${slackItems}</ul>` : ""}${renderLine ? `<p>${escapeHtml(renderLine)}</p>` : ""}${items ? `<p>Reader notifications had trouble in the last 24 hours. No reader's sign-up was changed.</p><ul>${items}</ul>` : ""}`,
      });
    }
    await supabase.from("queue_alert_log").upsert([{ alert_key: key, last_notified_at: new Date().toISOString() }], { onConflict: "alert_key" });
    return { failed: failed.length, stuck: stuck.length, emails: emailLines.length, slack: slackLines.length };
  } catch (e) { console.error("Push check failed", e instanceof Error ? e.message : "unknown"); return null; }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const supabase = createClient(supabaseUrl, serviceKey);
  { const t = await ownerTestAlert(req, supabase, "queue-alert-monitor", corsHeaders); if (t) return t; }

  // System job: scheduled callers (vault job secret / service key) or admins only.
  { const _deny = await requireSystemOrAdmin(req, createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), corsHeaders); if (_deny) return _deny; }

  try {
    await emailRedFeeds(supabase, resendApiKey);
    const capacity = await checkCapacity(supabase, resendApiKey);
    const deepseek = await watchDeepseek(supabase, resendApiKey);
    const aiSpend = await checkAiSpend(supabase, resendApiKey, deepseek?.balanceUsd ?? null);
    await checkPush(supabase, resendApiKey);
    if (aiSpend) console.log('AI spend check', JSON.stringify(aiSpend));
    let force = false;
    try {
      const body = await req.json();
      if (body && body.force === true) force = true;
    } catch (_) { /* no body */ }

    // Widen the fetch window so we catch both failed and stuck items
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: jobs, error } = await supabase
      .from("content_generation_queue")
      .select("id,status,attempts,max_attempts,error_message,created_at,started_at,completed_at,slidetype,article_id,topic_article_id,ai_provider,result_data")
      .in("status", ["failed", "processing", "pending"])
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;

    const flagged: Array<{ job: QueueJob; category: string; ageMinutes: number; alertKey: string }> = [];
    for (const job of (jobs || []) as QueueJob[]) {
      const { category, ageMinutes } = classify(job);
      if (!category) continue;
      // Alert key: one alert per job per category (dedup regardless of retries)
      const alertKey = `${job.id}:${category}`;
      flagged.push({ job, category, ageMinutes, alertKey });
    }

    if (flagged.length === 0) {
      return new Response(JSON.stringify({ success: true, flagged: 0, emailed: 0, capacity, deepseek }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Deduplicate against recent notifications
    const keys = flagged.map((f) => f.alertKey);
    const cutoff = new Date(Date.now() - DEDUP_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
    const { data: recentLogs } = await supabase
      .from("queue_alert_log")
      .select("alert_key,last_notified_at")
      .in("alert_key", keys)
      .gte("last_notified_at", cutoff);
    const alreadyNotified = new Set((recentLogs || []).map((r: any) => r.alert_key));

    const toNotify = force ? flagged : flagged.filter((f) => !alreadyNotified.has(f.alertKey));

    if (toNotify.length === 0) {
      return new Response(JSON.stringify({ success: true, flagged: flagged.length, emailed: 0, skipped_deduped: flagged.length }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let emailed = false;
    if (resendApiKey) {
      const resend = new Resend(resendApiKey);
      const rowsHtml = toNotify
        .sort((a, b) => a.category.localeCompare(b.category))
        .map(({ job, category, ageMinutes }) => {
          const errRaw = job.error_message || (job.result_data && (job.result_data.error || job.result_data.message)) || "(no error message captured)";
          const err = escapeHtml(String(errRaw)).slice(0, 2000);
          const colour = category === "repeatedly_failed" ? "#c0392b" : category === "stuck_processing" ? "#b7791f" : "#7d5fff";
          return `
            <tr>
              <td style="padding:8px;border-bottom:1px solid #eee;font-family:monospace;font-size:12px;">${job.id.slice(0, 8)}…</td>
              <td style="padding:8px;border-bottom:1px solid #eee;"><span style="font-weight:600;color:${colour}">${category}</span></td>
              <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(job.slidetype || "-")}</td>
              <td style="padding:8px;border-bottom:1px solid #eee;">${job.attempts}/${job.max_attempts}</td>
              <td style="padding:8px;border-bottom:1px solid #eee;">${ageMinutes}m</td>
              <td style="padding:8px;border-bottom:1px solid #eee;color:#555;"><pre style="white-space:pre-wrap;margin:0;font-size:12px;">${err}</pre></td>
            </tr>`;
        })
        .join("");

      const summary = {
        repeatedly_failed: toNotify.filter((f) => f.category === "repeatedly_failed").length,
        stuck_processing: toNotify.filter((f) => f.category === "stuck_processing").length,
        stalled_pending: toNotify.filter((f) => f.category === "stalled_pending").length,
      };

      const html = `
        <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:920px;margin:0 auto;">
          <h2 style="color:#111;">Queue Alert — ${toNotify.length} job(s) need attention</h2>
          <p style="color:#555;">
            Repeatedly failed: <strong>${summary.repeatedly_failed}</strong> ·
            Stuck processing (&gt;${STUCK_PROCESSING_MINUTES}m): <strong>${summary.stuck_processing}</strong> ·
            Stalled pending (&gt;${STALLED_PENDING_MINUTES}m): <strong>${summary.stalled_pending}</strong>
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="text-align:left;background:#fafafa;">
                <th style="padding:8px;border-bottom:2px solid #eee;">Job</th>
                <th style="padding:8px;border-bottom:2px solid #eee;">Category</th>
                <th style="padding:8px;border-bottom:2px solid #eee;">Slide</th>
                <th style="padding:8px;border-bottom:2px solid #eee;">Attempts</th>
                <th style="padding:8px;border-bottom:2px solid #eee;">Age</th>
                <th style="padding:8px;border-bottom:2px solid #eee;">Last error / HTTP payload</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <p style="color:#888;font-size:12px;margin-top:24px;">Generated ${new Date().toUTCString()} · Use Admin → Queue Manager → Retrigger to reset.</p>
        </div>`;

      try {
        await resend.emails.send({
          from: "Curatr Queue <noreply@curatr.pro>",
          to: [OWNER_EMAIL],
          subject: `⚠️ Queue: ${toNotify.length} job(s) failed or stuck`,
          html,
        });
        emailed = true;
      } catch (mailErr) {
        console.error("[queue-alert-monitor] email failed:", mailErr);
      }
    } else {
      console.warn("[queue-alert-monitor] RESEND_API_KEY not configured; skipping email");
    }

    // Record dedup entries (upsert) even if email failed to avoid tight loops
    if (toNotify.length > 0) {
      const now = new Date().toISOString();
      await supabase
        .from("queue_alert_log")
        .upsert(
          toNotify.map((f) => ({ alert_key: f.alertKey, job_id: f.job.id, last_notified_at: now })),
          { onConflict: "alert_key" }
        );
    }

    return new Response(
      JSON.stringify({ success: true, flagged: flagged.length, notified: toNotify.length, emailed }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[queue-alert-monitor] error:", err);
    return new Response(JSON.stringify({ success: false, error: "Queue alert check failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});