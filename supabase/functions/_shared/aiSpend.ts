/**
 * Curatr's own record of AI calls, and the daily spend rules (pure).
 * `recordAiCall` writes one api_usage row per model call (never throws, never blocks the caller for long);
 * `spendAlerts` decides what the daily email says. Checked by src/test/aiSpend.test.ts.
 */
import { deepseekCostUsd } from './deepseekPrices.ts';

/** The workspace's monthly AI spending limit, in Lovable credits. Keep in step with the limit in workspace settings. */
export const AI_MONTHLY_LIMIT_CREDITS = 1200;
export const MONTH_WARN_SHARE = 0.8; // warn when the month is heading over 80% of the limit
export const SPIKE_RATIO = 1.5; // a job 50% or more above its 7-day average
export const SPIKE_MIN_DAYS = 3; // days of history needed before a spike can be judged
export const SPIKE_MIN_AMOUNT = 1; // ignore jobs spending under 1 credit (or $1) a day

/** Lovable credits per token on the gateway. Other providers (DeepSeek, OpenAI pictures) are billed elsewhere. */
const GATEWAY_PRICES: Record<string, { input: number; output: number }> = {
  'openai/gpt-6-astra': { input: 0.00004, output: 0.0002 },
  'google/gemini-3.8-flash': { input: 0.000003, output: 0.000015 },
  'openai/gpt-6-luna': { input: 0.0000004, output: 0.000002 },
  'openai/gpt-6.1-terra': { input: 0.000004, output: 0.00002 },
};

export function gatewayCredits(model: string, inputTokens: number | null | undefined, outputTokens: number | null | undefined): number | null {
  const p = GATEWAY_PRICES[model];
  if (!p || inputTokens == null || outputTokens == null) return null;
  return Math.round((inputTokens * p.input + outputTokens * p.output) * 1e6) / 1e6;
}

/** What one Firecrawl page costs in US dollars (Hobby plan rate), recorded with every paid page fetch. */
export const FIRECRAWL_PAGE_USD = 0.006;

/** DeepSeek balance levels, in US dollars: warn below the first, urgent below the second. Change both here. */
export const DEEPSEEK_BALANCE = { warnUsd: 10, urgentUsd: 5 };

/** Why a call left DeepSeek for the Lovable gateway. */
export type FallbackReason = 'insufficient_balance' | 'rate_limit' | 'timeout' | 'error';
export function fallbackReason(status: number | null | undefined, detail = ''): FallbackReason {
  if (status === 402 || /insufficient balance/i.test(detail)) return 'insufficient_balance';
  if (status === 429 || /rate.?limit/i.test(detail)) return 'rate_limit';
  if (status == null && /time(d)?.?out|abort/i.test(detail)) return 'timeout';
  return 'error';
}

/** The dollar balance from DeepSeek's GET /user/balance reply, or null when it holds none. */
export function parseDeepseekBalance(data: unknown): number | null {
  const infos = (data as { balance_infos?: { currency?: string; total_balance?: string | number }[] } | null)?.balance_infos;
  const usd = Array.isArray(infos) ? infos.find((b) => b?.currency === 'USD') : null;
  const n = usd ? Number(usd.total_balance) : NaN;
  return Number.isFinite(n) ? n : null;
}

export async function fetchDeepseekBalance(key: string | undefined): Promise<{ usd: number | null; error?: string }> {
  if (!key) return { usd: null, error: 'no key' };
  try {
    const r = await fetch('https://api.deepseek.com/user/balance', { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) { await r.body?.cancel(); return { usd: null, error: `status ${r.status}` }; }
    const usd = parseDeepseekBalance(await r.json());
    return usd == null ? { usd, error: 'no dollar balance in reply' } : { usd };
  } catch (e) { return { usd: null, error: String(e) }; }
}

export type AiOutcome = 'ok' | 'refused' | 'failed';
/** Refused = the provider turned us away (no balance, spending limit, rate limit); anything else that isn't ok is a failure. */
export function aiOutcome(status: number | null | undefined, detail = ''): AiOutcome {
  if (status != null && status >= 200 && status < 300) return 'ok';
  return status === 402 || status === 403 || status === 429 || /credit|payment|spending|hard_block|quota|rate.?limit|insufficient balance/i.test(detail) ? 'refused' : 'failed';
}

export interface AiCall {
  /** What the call was for, e.g. events_reading, event_writing, slide-generation. */
  job: string;
  /** gateway | deepseek | openai | replicate-* | firecrawl */
  provider: string;
  model: string;
  outcome: AiOutcome;
  inputTokens?: number | null;
  outputTokens?: number | null;
  /** DeepSeek's own split of the input tokens, as its reply gave it. Without it the cost is left empty. */
  cacheHitTokens?: number | null;
  cacheMissTokens?: number | null;
  /** The provider's own billed units for this call (Firecrawl credits); recorded in place of tokens. */
  units?: number | null;
  /** Provider cost in US dollars, for calls billed outside the gateway (own keys). */
  costUsd?: number | null;
  topicId?: string | null;
  userId?: string | null;
  /** The events source a reading call was for. */
  sourceId?: string | null;
  /** A test or replay run of ours: kept out of the daily spend check and shown on its own line. */
  test?: boolean;
  /** Set on the gateway call that ran because DeepSeek did not answer. */
  fallbackReason?: FallbackReason | null;
  /** Set when the call was one rung of a model ladder (modelLadder.ts). */
  ladder?: { run: string; rung: number; result: string; failed: string[]; kinds: string[]; itemRef: string | null; escalated: boolean } | null;
}

/**
 * What goes in cost_usd. A stated cost stands. A DeepSeek call that answered is costed from its real token split
 * at DeepSeek's published prices, or left empty (null) when the reply gave no split. Everything else stays 0.
 */
export function callCostUsd(call: Pick<AiCall, 'provider' | 'model' | 'outcome' | 'costUsd' | 'cacheHitTokens' | 'cacheMissTokens' | 'outputTokens'>, at: Date = new Date()): number | null {
  if (call.costUsd != null) return call.costUsd;
  if (call.provider !== 'deepseek' || call.outcome !== 'ok') return 0;
  return deepseekCostUsd(call.model, { cacheHit: call.cacheHitTokens, cacheMiss: call.cacheMissTokens, output: call.outputTokens }, at);
}

export async function recordAiCall(call: AiCall): Promise<void> {
  try {
    // Read through globalThis so the pure rules in this file also load in the app's tests.
    const env = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;
    const url = env?.get('SUPABASE_URL');
    const key = env?.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return;
    const credits = call.provider === 'gateway' && call.outcome === 'ok' ? gatewayCredits(call.model, call.inputTokens, call.outputTokens) : null;
    await fetch(`${url}/rest/v1/api_usage`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({
        service_name: call.provider, operation: call.job.slice(0, 60), model: call.model, outcome: call.outcome,
        input_tokens: call.inputTokens ?? null, output_tokens: call.outputTokens ?? null,
        tokens_used: call.units ?? (call.inputTokens ?? 0) + (call.outputTokens ?? 0), cost_usd: callCostUsd(call), credits, is_test: call.test === true,
        topic_id: call.topicId ?? null, user_id: call.userId ?? null, fallback_reason: call.fallbackReason ?? null, source_id: call.sourceId ?? null,
        ...(call.ladder ? {
          ladder_run: call.ladder.run || null, rung: call.ladder.rung, check_result: call.ladder.result, failed_checks: call.ladder.failed.slice(0, 12).map((f) => f.slice(0, 80)),
          kinds: call.ladder.kinds, item_ref: call.ladder.itemRef, escalated: call.ladder.escalated,
        } : {}),
      }),
      signal: AbortSignal.timeout(3000),
    }).then((r) => r.body?.cancel());
  } catch (_) { /* a missing record must never break the job */ }
}

// ---------- daily rules (pure) ----------

const JOB_NAMES: [RegExp, string][] = [
  [/^events_reading$/, 'Events reading'],
  [/^event_writing$|^event_copy$/, 'Event writing'],
  [/^image_generation$|picture|illustrat/, 'Pictures'],
  [/^animation$/, 'Animations'],
  [/^scrape$|^source_resilience$|^events_fetch$|^source_discovery$/, 'Page fetching'],
  [/^slide-|^post-copy|^deepseek|story|rewrite/, 'Stories'],
  [/^event-category-check$|^tagging$|^place-check$|^classify-stories$|taxonomy/, 'Sorting and tags'],
];
export function jobName(job: string): string {
  for (const [re, name] of JOB_NAMES) if (re.test(job)) return name;
  return job === 'llm' ? 'Other' : job;
}

/** One row of ai_spend_daily: a London day, a job, a provider and a model. */
export interface SpendRow { day: string; job: string; provider: string; model: string; calls: number; refused: number; failed: number; credits: number; usd: number }

export interface SpendAlert { key: string; title: string; detail: string; urgent?: boolean }

export function balanceAlert(usd: number | null | undefined, levels = DEEPSEEK_BALANCE): SpendAlert | null {
  if (usd == null || usd >= levels.warnUsd) return null;
  const urgent = usd < levels.urgentUsd;
  return {
    key: 'deepseek-balance', urgent,
    title: `DeepSeek balance is $${usd.toFixed(2)}`,
    detail: `Below $${urgent ? levels.urgentUsd : levels.warnUsd}. When it runs out, story writing moves to Lovable credits. Top up at platform.deepseek.com.`,
  };
}

/** One row of ai_fallbacks_daily: a London day, a job, a reason. */
export interface FallbackRow { day: string; job: string; reason: string; calls: number }
const REASON_WORDS: Record<string, string> = { insufficient_balance: 'insufficient balance', rate_limit: 'rate limit', timeout: 'timeout', error: 'error' };

/** Calls that moved from DeepSeek to the Lovable gateway on `day`. Any insufficient balance makes it urgent. */
export function fallbackAlert(rows: FallbackRow[], day: string): SpendAlert | null {
  const list = rows.filter((r) => r.day === day && r.calls > 0);
  if (!list.length) return null;
  const tally = (pick: (r: FallbackRow) => string) => {
    const m = new Map<string, number>();
    for (const r of list) m.set(pick(r), (m.get(pick(r)) ?? 0) + r.calls);
    return [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
  };
  const n = list.reduce((s, r) => s + r.calls, 0);
  return {
    key: 'deepseek-fallback', urgent: list.some((r) => r.reason === 'insufficient_balance'),
    title: `${n} call${n === 1 ? '' : 's'} fell back from DeepSeek to the Lovable gateway`,
    detail: `On ${day}. Jobs: ${tally((r) => jobName(r.job))}. Reason: ${tally((r) => REASON_WORDS[r.reason] ?? r.reason)}.`,
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

/** One row of ai_test_spend_daily: our own test and replay runs on a London day. */
export interface TestSpendRow { day: string; calls: number; credits: number; usd: number }
/** The separate line for test and replay runs; null when there were none that day. Never part of an alert. */
export function testSpendLine(rows: TestSpendRow[], day: string): string | null {
  const r = rows.find((x) => x.day === day);
  if (!r || r.calls <= 0) return null;
  const spend = [r.credits > 0 ? `${round(r.credits)} credits` : '', r.usd > 0 ? `$${r.usd.toFixed(2)}` : ''].filter(Boolean).join(' and ');
  return `Tests and replays, not counted above: ${r.calls} call${r.calls === 1 ? '' : 's'}${spend ? `, ${spend}` : ''}.`;
}

/**
 * `day` is the complete London day being judged (yesterday); `rows` cover it and the 7 days before.
 * A job's amount is its Lovable credits, or dollars for jobs billed elsewhere (pictures).
 */
export function spendAlerts(rows: SpendRow[], day: string, daysInMonth: number, limit = AI_MONTHLY_LIMIT_CREDITS): SpendAlert[] {
  const alerts: SpendAlert[] = [];
  const prior = [...new Set(rows.map((r) => r.day))].filter((d) => d < day).sort().slice(-7);
  const jobs = new Map<string, SpendRow[]>();
  for (const r of rows) jobs.set(jobName(r.job), [...(jobs.get(jobName(r.job)) ?? []), r]);

  for (const [name, list] of jobs) {
    const inCredits = list.some((r) => r.credits > 0);
    const amount = (r: SpendRow) => (inCredits ? r.credits : r.usd);
    const unit = inCredits ? 'credits' : 'dollars';
    const on = (d: string) => list.filter((r) => r.day === d).reduce((n, r) => n + amount(r), 0);
    const today = on(day);
    if (prior.length >= SPIKE_MIN_DAYS && today >= SPIKE_MIN_AMOUNT) {
      const avg = prior.reduce((n, d) => n + on(d), 0) / prior.length;
      if (avg > 0 && today >= avg * SPIKE_RATIO) {
        const models = [...new Set(list.filter((r) => r.day === day && amount(r) > 0).map((r) => r.model).filter(Boolean))].join(', ');
        alerts.push({
          key: `spike:${name}`,
          title: `${name} spend is up ${Math.round((today / avg - 1) * 100)}%`,
          detail: `${round(today)} ${unit} on ${day}, against a ${prior.length}-day average of ${round(avg)}.${models ? ` Model: ${models}.` : ''}`,
        });
      }
    }
    const turnedAway = list.filter((r) => r.day === day && r.refused > 0);
    if (turnedAway.length) {
      const n = turnedAway.reduce((s, r) => s + r.refused, 0);
      const who = [...new Set(turnedAway.map((r) => (r.provider === 'deepseek' ? 'DeepSeek' : r.provider === 'gateway' ? `the Lovable gateway${r.model ? ` (${r.model})` : ''}` : r.provider)))].join(' and ');
      alerts.push({ key: `refused:${name}`, title: `${name}: ${n} AI calls refused`, detail: `Refused by ${who} on ${day}. This usually means a balance or spending limit has run out.` });
    }
  }

  // Month: the recent daily rate of gateway credits, carried across the whole month.
  const recent = [...prior, day];
  const daily = recent.map((d) => rows.filter((r) => r.day === d).reduce((n, r) => n + r.credits, 0));
  const rate = daily.reduce((a, b) => a + b, 0) / recent.length;
  const projected = rate * daysInMonth;
  if (projected >= limit * MONTH_WARN_SHARE) {
    alerts.push({
      key: 'month',
      title: `AI use is heading for ${Math.round((projected / limit) * 100)}% of the monthly limit`,
      detail: `About ${round(rate)} credits a day over the last ${recent.length} day${recent.length === 1 ? '' : 's'}, which is ${Math.round(projected)} over a ${daysInMonth}-day month against a limit of ${limit}.`,
    });
  }
  return alerts;
}

/** The breakdown shown under the alerts: one line per job and model for the day. */
const PROVIDER_NAMES: [RegExp, string][] = [[/^gateway$/, 'Lovable gateway'], [/^deepseek/, 'DeepSeek'], [/^openai/, 'OpenAI'], [/^replicate/, 'Replicate'], [/^firecrawl/, 'Firecrawl']];
export function providerName(provider: string): string {
  for (const [re, name] of PROVIDER_NAMES) if (re.test(provider)) return name;
  return provider;
}

export function spendBreakdown(rows: SpendRow[], day: string): { job: string; provider: string; model: string; calls: number; credits: number; usd: number; refused: number }[] {
  const out = new Map<string, { job: string; provider: string; model: string; calls: number; credits: number; usd: number; refused: number }>();
  for (const r of rows.filter((x) => x.day === day)) {
    const k = `${jobName(r.job)}|${providerName(r.provider)}|${r.model || r.provider}`;
    const cur = out.get(k) ?? { job: jobName(r.job), provider: providerName(r.provider), model: r.model || r.provider, calls: 0, credits: 0, usd: 0, refused: 0 };
    cur.calls += r.calls; cur.credits += r.credits; cur.usd += r.usd; cur.refused += r.refused;
    out.set(k, cur);
  }
  return [...out.values()].sort((a, b) => b.credits - a.credits || b.usd - a.usd || b.calls - a.calls);
}

// ---------- model ladder (pure) ----------

/** One row of ai_ladder_items_daily: a London day and a job. */
export interface LadderItemsRow { day: string; job: string; items: number; climbed: number; flagged: number }
/** One row of ai_ladder_daily. */
export interface LadderRungRow { day: string; job: string; rung: number; model: string; calls: number; credits: number; passed: number; failed: number; flagged: number; errors: number; samples: number; mismatches: number }

/**
 * A job whose share of items climbing the ladder is well above its 7-day average, or whose share
 * accepted with a flag at the top rung has doubled. `rules` = ESCALATION_ALERT in modelLadder.ts.
 */
export function ladderAlerts(rows: LadderItemsRow[], day: string, rules = { ratio: 1.5, minItems: 10, flaggedRatio: 2 }): SpendAlert[] {
  const alerts: SpendAlert[] = [];
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  for (const job of [...new Set(rows.map((r) => r.job))]) {
    const mine = rows.filter((r) => r.job === job);
    const today = mine.find((r) => r.day === day);
    const prior = mine.filter((r) => r.day < day).sort((a, b) => a.day.localeCompare(b.day)).slice(-7);
    const before = prior.reduce((a, r) => ({ items: a.items + r.items, climbed: a.climbed + r.climbed, flagged: a.flagged + r.flagged }), { items: 0, climbed: 0, flagged: 0 });
    if (!today || today.items < rules.minItems || prior.length < SPIKE_MIN_DAYS || before.items < rules.minItems) continue;
    const rate = today.climbed / today.items;
    const avg = before.climbed / before.items;
    if (rate > 0 && rate >= avg * rules.ratio && today.climbed - avg * today.items >= 2) {
      alerts.push({ key: `ladder:${jobName(job)}`, title: `${jobName(job)}: more items needed a dearer model`, detail: `${pct(rate)} of ${today.items} items climbed on ${day}, against a ${prior.length}-day average of ${pct(avg)}.` });
    }
    const flagRate = today.flagged / today.items;
    const flagAvg = before.flagged / before.items;
    if (today.flagged >= 3 && flagRate >= flagAvg * rules.flaggedRatio) {
      alerts.push({ key: `ladder-flagged:${jobName(job)}`, title: `${jobName(job)}: more items failed checks on every model`, detail: `${today.flagged} of ${today.items} items were accepted with a flag on ${day} (${pct(flagRate)}), against a ${prior.length}-day average of ${pct(flagAvg)}.` });
    }
  }
  return alerts;
}
