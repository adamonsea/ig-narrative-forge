import { requireSystemOrAdmin } from '../_shared/auth.ts';
import { OWNER_ALERT_EMAIL, ownerTestAlert } from '../_shared/ownerEmail.ts';
import { FEATURES } from '../_shared/parked-features.ts';
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { feedTemperature, judgeEventSource, judgeSource, newAlertKeys, type SourceVerdict } from '../_shared/sourceHealthRules.ts';
import { probeSource } from '../_shared/sourceHealRuntime.ts';
import { canHeal } from '../_shared/sourceHeal.ts';
import { gatherChangeTimes } from '../_shared/gatherChanges.ts';

// Daily source health: measured only from the live pipeline (topic_articles for news sources,
// events for events sources), only for active sources on live feeds (active, not archived).
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const DAY = 86_400_000;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

// deno-lint-ignore no-explicit-any
async function pageAll(q: () => any): Promise<any[]> {
  const out: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q().range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  // deno-lint-ignore no-explicit-any
  return out as any[];
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  { const t = await ownerTestAlert(req, supabase, "source-health-monitor", corsHeaders); if (t) return t; }
  { const _deny = await requireSystemOrAdmin(req, supabase, corsHeaders); if (_deny) return _deny; }

  try {
    let sendEmail = true; let test = false; let forceWeekly = false;
    try {
      const body = await req.json();
      if (body?.sendEmail === false) sendEmail = false;
      if (body?.test === true) test = true;
      if (body?.weekly === true) forceWeekly = true;
    } catch (_) { /* no body */ }

    const now = Date.now();
    const since = new Date(now - 37 * DAY).toISOString();

    // Feeds
    const { data: topics, error: tErr } = await supabase.from('topics').select('id, name, slug, created_by, is_active, is_archived');
    if (tErr) throw tErr;
    const live = (topics || []).filter((t) => t.is_active && !t.is_archived);
    const liveIds = new Set(live.map((t) => t.id));
    const [{ data: supers }, { data: agencyFeeds }] = await Promise.all([
      supabase.from('user_roles').select('user_id').eq('role', 'superadmin'),
      supabase.from('agency_feeds').select('topic_id'),
    ]);
    const adminIds = new Set((supers || []).map((r) => r.user_id));
    const agencyIds = new Set((agencyFeeds || []).map((r) => r.topic_id));
    const isCustomer = (t: { id: string; created_by: string | null }) => agencyIds.has(t.id) || !adminIds.has(t.created_by ?? '');

    // Sources
    const [{ data: newsAll, error: nErr }, { data: eventAll, error: eErr }] = await Promise.all([
      supabase.from('content_sources').select('id, source_name, feed_url, canonical_domain, topic_id, created_at, last_failure_reason, last_failure_at, is_own')
        .eq('is_active', true).in('is_own', FEATURES.ownContent ? [false] : [false, true]),
      supabase.from('event_sources').select('id, name, url, topic_id, created_at, last_error, last_checked_at, consecutive_failures').eq('is_active', true),
    ]);
    if (nErr) throw nErr; if (eErr) throw eErr;
    // Judge only sources switched on for a live feed; switched-off links are never broken.
    const { data: links, error: lErr } = await supabase.from('topic_sources').select('topic_id, source_id').eq('is_active', true);
    if (lErr) throw lErr;
    const linkOn = new Set((links || []).map((l) => `${l.topic_id}:${l.source_id}`));
    const news = (newsAll || []).filter((s) => s.topic_id && liveIds.has(s.topic_id) && linkOn.has(`${s.topic_id}:${s.id}`));
    const evs = (eventAll || []).filter((s) => liveIds.has(s.topic_id));
    const archivedSources = (newsAll || []).length - news.length + (eventAll || []).length - evs.length;

    // Live pipeline arrivals
    const arrivals = await pageAll(() => supabase.from('topic_articles').select('source_id, topic_id, created_at').gte('created_at', since).order('created_at'));
    const eventRows = await pageAll(() => supabase.from('events').select('event_source_id, created_at').gte('created_at', since).not('event_source_id', 'is', null).order('created_at'));
    const londonToday = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    const upcomingRows = await pageAll(() => supabase.from('events').select('event_source_id').eq('status', 'published').gte('start_date', londonToday).not('event_source_id', 'is', null));
    const upcomingBySource = new Map<string, number>();
    for (const e of upcomingRows) upcomingBySource.set(e.event_source_id, (upcomingBySource.get(e.event_source_id) ?? 0) + 1);
    const bySource = new Map<string, number[]>(); const byTopic = new Map<string, number[]>();
    for (const a of arrivals) {
      const t = Date.parse(a.created_at);
      if (a.source_id) { const l = bySource.get(a.source_id) ?? []; l.push(t); bySource.set(a.source_id, l); }
      if (a.topic_id) { const l = byTopic.get(a.topic_id) ?? []; l.push(t); byTopic.set(a.topic_id, l); }
    }
    const byEventSource = new Map<string, number[]>();
    for (const e of eventRows) { const l = byEventSource.get(e.event_source_id) ?? []; l.push(Date.parse(e.created_at)); byEventSource.set(e.event_source_id, l); }

    // Latest error per news source (last 3 days): scrape runs, daily checks, source failure
    const errSince = new Date(now - 3 * DAY).toISOString();
    const [{ data: runs }, { data: daily }] = await Promise.all([
      supabase.from('scrape_runs').select('source_id, error_code, error_detail, urls_discovered, started_at').gte('started_at', errSince).order('started_at', { ascending: false }).limit(2000),
      supabase.from('daily_content_availability').select('source_id, error_message, success, created_at').gte('created_at', errSince).order('created_at', { ascending: false }).limit(2000),
    ]);
    const lastErr = new Map<string, { text: string; at: number }>();
    const consider = (id: string | null, text: string | null, at: string | null) => {
      if (!id || !text || !at) return;
      const t = Date.parse(at); const cur = lastErr.get(id);
      if (!cur || t > cur.at) lastErr.set(id, { text, at: t });
    };
    const latestRunSeen = new Set<string>();
    for (const r of runs || []) {
      if (!r.source_id || latestRunSeen.has(r.source_id)) continue;
      latestRunSeen.add(r.source_id);
      if (r.error_code === 'all_methods_failed') consider(r.source_id, `Blocked or unreachable: every method failed${r.error_detail ? ` (${r.error_detail})` : ''}`, r.started_at);
      else if (r.error_code === 'zero_extraction') consider(r.source_id, 'Page loaded but no links could be read (layout may have changed)', r.started_at);
      else if (r.error_code && r.error_detail) consider(r.source_id, r.error_detail, r.started_at);
    }
    for (const d of daily || []) if (d.success === false) consider(d.source_id, d.error_message, d.created_at);
    for (const s of news) consider(s.id, s.last_failure_reason, s.last_failure_at);

    // Judge
    type Row = { id: string; kind: 'news' | 'events'; name: string; domain: string | null; topic_id: string; v: SourceVerdict; a24: number; a7: number };
    const rows: Row[] = [];
    for (const s of news) {
      const a = bySource.get(s.id) ?? []; const e = lastErr.get(s.id);
      rows.push({ id: s.id, kind: 'news', name: s.source_name, domain: s.canonical_domain, topic_id: s.topic_id,
        v: judgeSource({ now, createdAt: s.created_at ? Date.parse(s.created_at) : null, arrivals: a.filter((t) => now - t <= 30 * DAY), error: e?.text ?? null, errorAt: e?.at ?? null, codeChanges: gatherChangeTimes() }),
        a24: a.filter((t) => now - t <= DAY).length, a7: a.filter((t) => now - t <= 7 * DAY).length });
    }
    for (const s of evs) {
      const a = byEventSource.get(s.id) ?? [];
      let host: string | null = null; try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch { /* keep null */ }
      rows.push({ id: s.id, kind: 'events', name: s.name || host || 'Events source', domain: host, topic_id: s.topic_id,
        v: judgeEventSource({ now, createdAt: s.created_at ? Date.parse(s.created_at) : null, arrivals: a.filter((t) => now - t <= 30 * DAY),
          error: s.last_error ?? null, errorAt: s.last_error && s.last_checked_at ? Date.parse(s.last_checked_at) : null }, upcomingBySource.get(s.id) ?? 0, s.consecutive_failures ?? 0),
        a24: a.filter((t) => now - t <= DAY).length, a7: a.filter((t) => now - t <= 7 * DAY).length });
    }

    // Heal only broken news sources, before owner alerts. Never treat quiet sites as blocked.
    const { data: healHistory } = await supabase.from('source_heal_attempts').select('source_id, status, created_at').order('created_at', { ascending: false }).limit(1000);
    const healBySource = new Map<string, string>();
    for (const h of healHistory || []) if (h.source_id && !healBySource.has(h.source_id)) healBySource.set(h.source_id, h.status);
    if (sendEmail && !test) {
      let tried = 0;
      for (const r of rows.filter((r) => r.kind === 'news' && r.v.state === 'broken' && r.v.broken_kind !== 'curatr')) {
        if (tried >= 2) break; // Bound each daily job's wall time as well as paid requests.
        const src = news.find((s) => s.id === r.id);
        if (!src?.feed_url) continue;
        if (!canHeal((healHistory || []).filter((h) => h.source_id === r.id).map((h) => Date.parse(h.created_at)), now)) continue;
        try {
          tried++;
          const read = await probeSource(supabase, r.topic_id, src.feed_url, { sourceId: r.id, persist: true });
          healBySource.set(r.id, read.repaired ? 'repaired' : read.outcome);
          if (read.repaired) r.v = { ...r.v, state: 'quiet', broken_kind: null, detail: 'Reading restored; next gather will use the working route' };
        } catch (e) { console.warn('Source heal deferred', r.id, e instanceof Error ? e.message : e); }
      }
    }
    const topicName = new Map(live.map((t) => [t.id, t.name]));
    const iso = new Date(now).toISOString();
    if (rows.length) {
      const { error } = await supabase.from('source_health_checks').upsert(rows.map((r) => ({
        source_id: r.id, topic_id: r.topic_id, source_name: r.name, canonical_domain: r.domain, source_kind: r.kind,
        status: r.v.state, broken_kind: r.v.broken_kind, reason_code: r.v.broken_kind ?? r.v.state, reason_detail: r.v.detail,
        articles_last_window: r.a7, arrivals_24h: r.a24, window_days: 7, normal_gap_days: r.v.normal_gap_days,
        last_arrival_at: r.v.last_arrival_at ? new Date(r.v.last_arrival_at).toISOString() : null,
        feed_name: topicName.get(r.topic_id) ?? null, checked_at: iso, updated_at: iso,
      })), { onConflict: 'source_id' });
      if (error) throw error;
    }
    // Drop verdicts for sources no longer judged (switched off, archived or deleted).
    if (!test) {
      const { error: pruneErr } = await supabase.from('source_health_checks').delete().lt('checked_at', iso);
      if (pruneErr) throw pruneErr;
    }

    // Feed temperature
    // deno-lint-ignore no-explicit-any
    const temps: any[] = [];
    for (const t of live) {
      const { data: pub } = await supabase.from('stories').select('published_at, created_at, topic_articles!inner(topic_id)')
        .eq('topic_articles.topic_id', t.id).eq('is_published', true).order('published_at', { ascending: false, nullsFirst: false }).limit(1);
      const mine = rows.filter((r) => r.topic_id === t.id);
      const ft = feedTemperature(now, byTopic.get(t.id) ?? []);
      temps.push({
        topic_id: t.id, feed_name: t.name, slug: t.slug, is_customer: isCustomer(t), ...ft,
        last_published_at: pub?.[0]?.published_at ?? pub?.[0]?.created_at ?? null,
        sources_healthy: mine.filter((r) => r.v.state === 'healthy').length,
        sources_quiet: mine.filter((r) => r.v.state === 'quiet').length,
        sources_broken: mine.filter((r) => r.v.state === 'broken').length,
        checked_at: iso,
      });
    }
    temps.sort((a, b) => Number(b.is_customer) - Number(a.is_customer) || a.feed_name.localeCompare(b.feed_name));
    if (temps.length) { const { error } = await supabase.from('feed_temperature').upsert(temps, { onConflict: 'topic_id' }); if (error) throw error; }

    const counts = {
      healthy: rows.filter((r) => r.v.state === 'healthy').length,
      quiet: rows.filter((r) => r.v.state === 'quiet').length,
      broken_site: rows.filter((r) => r.v.broken_kind === 'site').length,
      broken_curatr: rows.filter((r) => r.v.broken_kind === 'curatr').length,
      archived_sources: archivedSources,
    };
    const customerAttention = temps.filter((t) => t.is_customer && (t.below_normal || t.sources_broken > 0));

    // Email decision
    const currentKeys = [
      ...rows.filter((r) => r.v.state === 'broken' && (r.kind === 'events' || r.v.broken_kind === 'curatr' || ['unreadable', 'partial', 'failed'].includes(healBySource.get(r.id) ?? ''))).map((r) => `broken:${r.id}:${r.v.broken_kind}`),
      ...temps.filter((t) => t.is_customer && t.below_normal).map((t) => `below:${t.topic_id}`),
    ];
    const { data: sentRows } = await supabase.from('source_health_alerts_sent').select('item_key');
    const sent = new Set((sentRows || []).map((r) => r.item_key));
    const fresh = newAlertKeys(currentKeys, sent);
    const weekly = forceWeekly || new Date(now).getUTCDay() === 1;
    const kind = test ? 'test' : weekly ? 'weekly' : fresh.length ? 'daily' : null;

    let emailed = false;
    const key = Deno.env.get('RESEND_API_KEY');
    if (sendEmail && kind && key) {
      const lead = customerAttention.length ? `${customerAttention.length} customer feed${customerAttention.length === 1 ? '' : 's'} need${customerAttention.length === 1 ? 's' : ''} attention` : 'Customer feeds: all healthy';
      const freshSet = new Set(fresh);
      // deno-lint-ignore no-explicit-any
      const feedLine = (t: any) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">${esc(t.feed_name)}${t.is_customer ? '' : ' <span style="color:#888">(yours)</span>'}${t.below_normal ? ' <b style="color:#b7791f">below normal</b>' : ''}</td><td style="padding:6px 8px;border-bottom:1px solid #eee">${t.arrived_24h} / ${t.arrived_7d}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;color:#555">${t.normal_24h} / ${t.normal_7d}</td><td style="padding:6px 8px;border-bottom:1px solid #eee">${t.last_published_at ? new Date(t.last_published_at).toUTCString().slice(5, 22) : 'never'}</td><td style="padding:6px 8px;border-bottom:1px solid #eee">${t.sources_healthy} · ${t.sources_quiet} · ${t.sources_broken}</td></tr>`;
      const srcLine = (r: Row) => `<li>${freshSet.has(`broken:${r.id}:${r.v.broken_kind}`) ? '<b>New</b> · ' : ''}${esc(r.name)} <span style="color:#888">(${esc(topicName.get(r.topic_id))}, ${r.kind})</span>: ${esc(r.v.detail)}</li>`;
      const broken = rows.filter((r) => r.v.state === 'broken');
      const quiet = rows.filter((r) => r.v.state === 'quiet');
      const showRows = kind === 'daily' ? broken.filter((r) => freshSet.has(`broken:${r.id}:${r.v.broken_kind}`)) : broken;
      const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:760px;margin:0 auto;color:#111">
        <p style="font-size:18px;font-weight:600">${esc(lead)}.</p>
        <p style="color:#555">Sources on live feeds: ${counts.healthy} healthy, ${counts.quiet} quiet, ${counts.broken_site + counts.broken_curatr} broken (${counts.broken_site} site, ${counts.broken_curatr} ours to check).</p>
        <h3>Feed temperature</h3>
        <table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;background:#fafafa"><th style="padding:6px 8px">Feed</th><th style="padding:6px 8px">Arrived 24h / 7d</th><th style="padding:6px 8px">Normal</th><th style="padding:6px 8px">Last published</th><th style="padding:6px 8px">Healthy · quiet · broken</th></tr></thead><tbody>${temps.map(feedLine).join('')}</tbody></table>
        ${showRows.filter((r) => r.v.broken_kind === 'curatr').length ? `<h3>Ours to check</h3><ul>${showRows.filter((r) => r.v.broken_kind === 'curatr').map(srcLine).join('')}</ul>` : ''}
        ${showRows.filter((r) => r.v.broken_kind === 'site').length ? `<h3>Site problems</h3><ul>${showRows.filter((r) => r.v.broken_kind === 'site').map(srcLine).join('')}</ul>` : ''}
        ${kind !== 'daily' && quiet.length ? `<h3>Quiet (low priority)</h3><ul>${quiet.map(srcLine).join('')}</ul>` : ''}
        <p style="color:#555">Not checked: ${counts.archived_sources} source${counts.archived_sources === 1 ? '' : 's'} on archived or switched-off feeds.</p>
        <p style="color:#888;font-size:12px">${kind === 'test' ? 'Test report. ' : ''}${kind === 'weekly' ? 'Weekly summary. ' : ''}Generated ${new Date(now).toUTCString()}.</p></div>`;
      const subject = `${kind === 'test' ? '[Test] ' : kind === 'weekly' ? 'Weekly: ' : ''}${lead}`;
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'Curatr Health <noreply@curatr.pro>', to: [OWNER_ALERT_EMAIL], subject, html }),
      });
      emailed = res.ok;
      if (!res.ok) console.error('health email failed', res.status, await res.text().catch(() => ''));
    }

    // Remember what was alerted (test runs don't count); clear items that recovered so a relapse alerts again.
    if (!test) {
      if (emailed && fresh.length) await supabase.from('source_health_alerts_sent').upsert(fresh.map((k) => ({ item_key: k, last_seen_at: iso })), { onConflict: 'item_key' });
      const gone = [...sent].filter((k) => !currentKeys.includes(k));
      if (gone.length) await supabase.from('source_health_alerts_sent').delete().in('item_key', gone);
    }

    await supabase.from('source_health_runs').insert({ ...counts, customer_feeds_below: temps.filter((t) => t.is_customer && t.below_normal).length, email_kind: kind, emailed });
    console.log(`[source-health-monitor] ${JSON.stringify(counts)} kind=${kind} emailed=${emailed}`);
    return new Response(JSON.stringify({ success: true, checked: rows.length, ...counts, feeds: temps.length, customer_attention: customerAttention.length, email_kind: kind, emailed }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("[source-health-monitor] error:", error);
    return new Response(JSON.stringify({ success: false, error: "Health check failed" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
