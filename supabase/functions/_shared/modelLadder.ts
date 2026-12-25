/**
 * The model ladder: every AI job tries its cheapest model first and climbs one rung only when
 * its own output fails that job's checks. One list per job (`LADDERS`), one runner (`runLadder`).
 * Nothing here knows about feeds, sources, events or pages: a job passes in how to ask a model
 * (`attempt`) and how to check the answer (`check`), and the kinds of item it is working on.
 * Kinds are general properties of an item (two languages, a very short source, a long page),
 * never a feed or source. Rules are pure; `ladderStats`, `underSampleCap` and `recordLadderCall`
 * are the only I/O. Checked by src/test/modelLadder.test.ts.
 */
import { recordAiCall, type AiOutcome } from './aiSpend.ts';

export type RungModel = 'deepseek' | 'luna' | 'gemini' | 'terra' | 'astra';

/** Every model a ladder may name. Add a model here, then place it in a ladder below. */
/** `price` is a rough cost per call relative to the others (credits per 1M input tokens); only the ratios matter. */
export const MODELS: Record<RungModel, { id: string; provider: 'gateway' | 'deepseek'; family: 'openai' | 'google' | 'deepseek'; price: number }> = {
  deepseek: { id: 'deepseek-v4-flash', provider: 'deepseek', family: 'deepseek', price: 0.3 },
  luna: { id: 'openai/gpt-6-luna', provider: 'gateway', family: 'openai', price: 0.4 },
  gemini: { id: 'google/gemini-3.8-flash', provider: 'gateway', family: 'google', price: 3 },
  terra: { id: 'openai/gpt-6.1-terra', provider: 'gateway', family: 'openai', price: 4 },
  astra: { id: 'openai/gpt-6-astra', provider: 'gateway', family: 'openai', price: 40 },
};

/** Cheapest first; the last rung is the reference and its answer is always accepted. Reorder here only. */
export const LADDERS = {
  event_writing: ['luna', 'terra', 'astra'],
  events_reading: ['deepseek', 'luna', 'gemini', 'terra', 'astra'],
} as const satisfies Record<string, readonly RungModel[]>;
export type LadderJob = keyof typeof LADDERS;
/**
 * Whether a job climbs its ladder in live work. Off = the job runs as it did before the ladder
 * (writing on the top rung; reading on the page's remembered reader, top rung if it finds nothing).
 * Turned on only once the replay against the reference model has passed (writing: on since 20 Dec 2026).
 */
export const LADDER_LIVE: Record<LadderJob, boolean> = { event_writing: true, events_reading: false };

/** A kind of item starts one rung higher once a rung has failed it this often (at least half; more when the rung is far cheaper than the next, see startRung). */
export const LEARN = { days: 28, minItems: 20, failShare: 0.5, /** share of items that try one rung below their learned start */ stepDownChance: 0.1 };
/** How often an accepted cheaper answer is re-run on the top rung, and the most per week. */
export const SAMPLE: Record<LadderJob, { rate: number; weeklyCap: number }> = {
  event_writing: { rate: 0.05, weeklyCap: 20 },
  events_reading: { rate: 0.03, weeklyCap: 5 },
};
/** Daily email: a job whose climb rate is this far above its 7-day average, or whose flagged share has doubled. */
export const ESCALATION_ALERT = { ratio: 1.5, minItems: 10, flaggedRatio: 2 };

export interface RungStat { kind: string; model: string; passed: number; failed: number }
export type CheckResult = 'pass' | 'fail' | 'flagged' | 'error' | 'sample' | 'sample_mismatch';

/** The rung an item starts on: for each of its kinds, past every rung that mostly fails that kind; the highest wins. */
export function startRung(ladder: readonly RungModel[], kinds: readonly string[], stats: readonly RungStat[], learn = LEARN): number {
  const top = ladder.length - 1;
  let start = 0;
  for (const kind of kinds) {
    let rung = 0;
    while (rung < top) {
      const id = MODELS[ladder[rung]!].id;
      const s = stats.find((x) => x.kind === kind && x.model === id);
      const total = s ? s.passed + s.failed : 0;
      // Skipping a rung only pays when it fails often enough to cost more than it saves: a rung a
      // hundredth of the price of the next is still worth trying when it passes one time in ten.
      const worthSkipping = Math.max(learn.failShare, 1 - MODELS[ladder[rung]!].price / MODELS[ladder[rung + 1]!].price);
      if (!s || total < learn.minItems || s.failed / total < worthSkipping) break;
      rung++;
    }
    start = Math.max(start, rung);
  }
  return start;
}

/** What one model call cost, for the per-call record. */
export interface CallUsage { outcome: AiOutcome; inputTokens?: number | null; outputTokens?: number | null; cacheHitTokens?: number | null; cacheMissTokens?: number | null }
export type Attempt<T> = { ok: true; output: T; usage: CallUsage } | { ok: false; error: string; usage: CallUsage };

export interface RungRecord {
  job: string; run: string; model: RungModel; rung: number; result: CheckResult; failed: string[];
  kinds: string[]; itemRef: string | null; escalated: boolean; usage: CallUsage;
}

export interface LadderResult<T> {
  /** The accepted answer, or null when no rung answered. */
  output: T | null;
  model: RungModel | null;
  rung: number;
  /** Checks the accepted answer still fails (only ever non-empty on the top rung). */
  failed: string[];
  flagged: boolean;
  /** Every answer that came back, in order, with its check failures. */
  steps: { model: RungModel; rung: number; output: T | null; failed: string[]; error?: string }[];
  /** A top-rung check read disagreed with the accepted cheaper answer. */
  sampleMismatch?: string[];
  error?: string;
}

export interface LadderOptions<T> {
  job: string;
  ladder: readonly RungModel[];
  start: number;
  kinds: string[];
  itemRef?: string | null;
  attempt: (model: RungModel, rung: number) => Promise<Attempt<T>>;
  /** Names of the checks this answer fails; empty = passes. */
  check: (output: T, model: RungModel) => string[];
  record?: (r: RungRecord) => Promise<void> | void;
  /** Top-rung check read on an accepted cheaper answer. */
  sample?: { should: () => Promise<boolean> | boolean; differences: (accepted: T, top: T) => string[] };
  /** Past this long, the next climb goes straight to the top rung. */
  budgetMs?: number;
  now?: () => number;
}

const runId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export async function runLadder<T>(o: LadderOptions<T>): Promise<LadderResult<T>> {
  const now = o.now ?? Date.now;
  const began = now();
  const top = o.ladder.length - 1;
  const run = runId();
  const steps: LadderResult<T>['steps'] = [];
  const rec = async (model: RungModel, rung: number, result: CheckResult, failed: string[], escalated: boolean, usage: CallUsage) => {
    try { await o.record?.({ job: o.job, run, model, rung, result, failed, kinds: o.kinds, itemRef: o.itemRef ?? null, escalated, usage }); } catch (_) { /* a missing record never breaks the job */ }
  };
  let rung = Math.min(Math.max(0, o.start), top);
  let escalated = false;
  let lastError = 'No model answered';
  while (rung <= top) {
    const model = o.ladder[rung]!;
    const a = await o.attempt(model, rung);
    if (!a.ok) {
      lastError = a.error;
      steps.push({ model, rung, output: null, failed: [], error: a.error });
      await rec(model, rung, 'error', [], escalated, a.usage);
    } else {
      const failed = o.check(a.output, model);
      steps.push({ model, rung, output: a.output, failed });
      if (!failed.length || rung === top) {
        let sampleMismatch: string[] | undefined;
        let result: CheckResult = failed.length ? 'flagged' : 'pass';
        if (!failed.length && rung < top && o.sample && (await o.sample.should())) {
          const topModel = o.ladder[top]!;
          const s = await o.attempt(topModel, top);
          if (s.ok) {
            const diff = o.sample.differences(a.output, s.output);
            if (diff.length) { sampleMismatch = diff; result = 'sample_mismatch'; }
          }
          await rec(topModel, top, 'sample', [], false, s.usage);
        }
        await rec(model, rung, result, sampleMismatch ?? failed, escalated, a.usage);
        return { output: a.output, model, rung, failed, flagged: failed.length > 0, steps, ...(sampleMismatch ? { sampleMismatch } : {}) };
      }
      await rec(model, rung, 'fail', failed, escalated, a.usage);
    }
    if (rung === top) break;
    rung = o.budgetMs != null && now() - began > o.budgetMs ? top : rung + 1;
    escalated = true;
  }
  return { output: null, model: null, rung: top, failed: [], flagged: false, steps, error: lastError };
}

// ---------- I/O ----------

const env = () => (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T | null> {
  const url = env()?.get('SUPABASE_URL');
  const key = env()?.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args), signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) { await r.body?.cancel(); return null; }
    return await r.json() as T;
  } catch (_) { return null; }
}

const statsCache = new Map<string, { at: number; rows: RungStat[] }>();
/** Pass and fail per kind and model over the learning window (kept for 10 minutes per worker). No record = start at the bottom. */
export async function ladderStats(job: string): Promise<RungStat[]> {
  const hit = statsCache.get(job);
  if (hit && Date.now() - hit.at < 600_000) return hit.rows;
  const data = await rpc<{ kind: string; model: string; passed: number; failed: number }[]>('ai_ladder_stats', { p_job: job, p_days: LEARN.days });
  const rows = (data ?? []).map((r) => ({ kind: r.kind, model: r.model, passed: Number(r.passed), failed: Number(r.failed) }));
  if (data) statsCache.set(job, { at: Date.now(), rows });
  return rows;
}

/** True when this item is picked for a top-rung check read and the week's cap still has room. */
export async function underSampleCap(job: LadderJob, random = Math.random): Promise<boolean> {
  const s = SAMPLE[job];
  if (random() >= s.rate) return false;
  const n = await rpc<number>('ai_ladder_samples_week', { p_job: job });
  return n != null && Number(n) < s.weeklyCap;
}

/** One api_usage row per rung, with its check result. */
export function recordLadderCall(r: RungRecord, extra: { topicId?: string | null; sourceId?: string | null; test?: boolean } = {}): Promise<void> {
  const m = MODELS[r.model];
  return recordAiCall({
    job: r.job, provider: m.provider, model: m.id, outcome: r.usage.outcome,
    inputTokens: r.usage.inputTokens ?? null, outputTokens: r.usage.outputTokens ?? null, cacheHitTokens: r.usage.cacheHitTokens ?? null, cacheMissTokens: r.usage.cacheMissTokens ?? null,
    topicId: extra.topicId ?? null, sourceId: extra.sourceId ?? null, ...(extra.test ? { test: true } : {}),
    ladder: { run: r.run, rung: r.rung, result: r.result, failed: r.failed, kinds: r.kinds, itemRef: r.itemRef, escalated: r.escalated },
  });
}
