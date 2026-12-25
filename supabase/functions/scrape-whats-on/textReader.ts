/**
 * The text reader: asks a model to list the events written on a page, word for word.
 * One entry point (`textCandidates`), no feed or page knowledge; models come from modelLadder.ts; read.ts checks every answer
 * against the page before anything is kept. A failure here is ours, never the site's.
 * astra is the reference reader; deepseek, luna, gemini and terra are cheaper and used only on
 * sources where they list the same events (readerChoice.ts). luna and terra are astra's smaller
 * relatives and take the same instructions and settings.
 */
import { z } from 'npm:zod@3';
import { createOpenAI } from 'npm:@ai-sdk/openai@4';
import { streamText, Output } from 'npm:ai@7';
import { llmFetch } from '../_shared/llm-router.ts';
import { READER_FAILED, readerFaultMessage } from '../_shared/eventSourceFailures.ts';
import { aiOutcome } from '../_shared/aiSpend.ts';
import { MODELS, type CallUsage } from '../_shared/modelLadder.ts';
import type { ReaderModel } from './readerChoice.ts';

const AI_BASE_URL = 'https://ai.gateway.lovable.dev/v1';
export const READER_MODEL_IDS = Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, m.id])) as Record<ReaderModel, string>;
/** Characters of page text sent to the reader at most. */
export const READER_MAX_CHARS = 24000;

export interface ReadMeta { sourceId?: string | null; topicId?: string | null; /** a test or replay run of ours: recorded as a test */ test?: boolean }

const CandidateSchema = z.object({
  events: z.array(z.object({
    title: z.string(),
    date_text: z.string(),
    time_text: z.string().nullable(),
    venue: z.string().nullable(),
  })),
});

const ASTRA_INSTRUCTIONS =
  'You list the events shown in the text of a venue or "what\'s on" web page, as JSON. ' +
  'Copy title, date_text, time_text and venue EXACTLY as they appear in the text, character for character. ' +
  'Never reformat, complete, translate or guess. date_text is the date written next to that event ' +
  '(for example "Thu 4 Dec", "4th December 2026", a run like "18 Nov – 13 Dec", or a weekly line like "every Monday"). ' +
  'Leave out any event that has no date or weekly day written in the text. ' +
  'time_text and venue are null when not written. At most 60 events. If there are none, return an empty list.';

/** The cheaper readers need the title and venue rules spelt out to list what astra lists. */
const CHEAPER_INSTRUCTIONS =
  'You list the events shown in the text of a venue or "what\'s on" web page, as JSON. ' +
  'Copy title, date_text, time_text and venue EXACTLY as they appear in the text, character for character. ' +
  'Never reformat, complete, translate or guess. ' +
  'title is the event\'s name line as written, whole, including any "... presents:" or similar lead-in on that same line. ' +
  'Leave out what is written on the lines after it: subtitle, support act, strapline, series note, price or label ' +
  '(for example "+ Support", "as part of ...", "50th Anniversary", "Benefit performance", "Sold out"). ' +
  'date_text is the date written next to that event ' +
  '(for example "Thu 4 Dec", "4th December 2026", a run like "18 Nov – 13 Dec", or a weekly line like "every Monday"). ' +
  'Leave out any event that has no date or weekly day written in the text. ' +
  'venue is the place where that event happens, copied whenever a place is written anywhere near the event ' +
  '(a venue, room, hall, park or town on a nearby line, or inside the event\'s own description); copy only the place name, without "at" or "in". ' +
  'A page may show an event twice, once with its dates and again elsewhere with its address or place: then give that place as the venue for every date of that event. ' +
  'venue is null only when no place is written near the event. time_text is null when not written. ' +
  'At most 60 events. If there are none, return an empty list.';
const JSON_SHAPE = ' Reply with one JSON object only, shaped {"events":[{"title":"...","date_text":"...","time_text":"..." or null,"venue":"..." or null}]}.';

/** Status and reason from a failed model call, wherever the SDK tucked them (the error, its cause or its retries). */
export function faultDetail(e: unknown): { status: number | null; detail: string } {
  const seen: unknown[] = [];
  const walk = (x: unknown) => {
    if (!x || typeof x !== 'object' || seen.includes(x) || seen.length > 8) return;
    seen.push(x);
    const o = x as Record<string, unknown>;
    walk(o['cause']); walk(o['lastError']);
    if (Array.isArray(o['errors'])) o['errors'].forEach(walk);
  };
  walk(e);
  let status: number | null = null;
  const parts: string[] = [];
  for (const x of seen) {
    const o = x as Record<string, unknown>;
    const s = Number(o['statusCode'] ?? o['status']);
    if (status === null && Number.isInteger(s) && s >= 400) status = s;
    for (const k of ['message', 'responseBody']) if (typeof o[k] === 'string') parts.push(o[k] as string);
  }
  if (typeof e === 'string') parts.push(e);
  return { status, detail: [...new Set(parts)].join(' | ').slice(0, 400) };
}

type Listed = unknown[] | { fault: string };
/** One reading and what the call cost; the caller records it (with its check result when on the ladder). */
export interface Reading { listed: Listed; usage: CallUsage }

/** DeepSeek through the shared router (which records the call), thinking off, answering as a JSON object. */
async function viaDeepseek(prompt: string, meta: ReadMeta): Promise<Reading> {
  const failed = (status: number | null, detail: string): Reading => {
    console.warn(`Text reader (deepseek) failed: status=${status ?? 'none'} ${detail}`);
    return { listed: { fault: readerFaultMessage(status, detail) }, usage: { outcome: aiOutcome(status ?? 0, detail) } };
  };
  try {
    const resp = await llmFetch({
      body: {
        model: READER_MODEL_IDS.deepseek,
        temperature: 0,
        max_tokens: 8000,
        response_format: { type: 'json_object' },
        // Its thinking step otherwise uses the whole answer budget on long pages and returns nothing.
        thinking: { type: 'disabled' },
        messages: [{ role: 'system', content: CHEAPER_INSTRUCTIONS + JSON_SHAPE }, { role: 'user', content: prompt }],
      },
    }, { context: 'events_reading', deepseekOnly: true, noRecord: true, sourceId: meta.sourceId, topicId: meta.topicId, ...(meta.test ? { test: true } : {}) });
    if (!resp.ok) return failed(resp.status, (await resp.text().catch(() => '')).slice(0, 400));
    const data = await resp.json();
    const raw = String(data?.choices?.[0]?.message?.content ?? '').replace(/^```(?:json)?\s*|\s*```$/g, '');
    const parsed = CandidateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return failed(null, `unexpected answer shape: ${parsed.error.message.slice(0, 200)}`);
    return { listed: parsed.data.events.slice(0, 60), usage: { outcome: 'ok', inputTokens: data?.usage?.prompt_tokens ?? null, outputTokens: data?.usage?.completion_tokens ?? null, cacheHitTokens: data?.usage?.prompt_cache_hit_tokens ?? null, cacheMissTokens: data?.usage?.prompt_cache_miss_tokens ?? null } };
  } catch (e) {
    const d = faultDetail(e);
    return failed(d.status, d.detail || String(e).slice(0, 200));
  }
}

/** A gateway model with a fixed answer shape. */
async function viaGateway(model: Exclude<ReaderModel, 'deepseek'>, prompt: string): Promise<Reading> {
  const id = MODELS[model].id;
  const openai = MODELS[model].family === 'openai'; // astra and its smaller relatives: same surface, instructions and settings
  const apiKey = Deno.env.get('LOVABLE_API_KEY');
  if (!apiKey) {
    console.warn('Text reader skipped: LOVABLE_API_KEY not configured');
    return { listed: { fault: READER_FAILED }, usage: { outcome: 'failed' } };
  }
  let streamError: unknown = null;
  const failed = (e: unknown): Reading => {
    const { status, detail } = faultDetail(e);
    console.warn(`Text reader (${model}) failed: status=${status ?? 'none'} ${detail}`);
    return { listed: { fault: readerFaultMessage(status, detail) }, usage: { outcome: aiOutcome(status ?? 0, detail) } };
  };
  try {
    const provider = createOpenAI({
      baseURL: AI_BASE_URL,
      apiKey,
      headers: { 'Lovable-API-Key': apiKey, 'X-Lovable-AIG-SDK': 'vercel-ai-sdk' },
    });
    const result = streamText({
      model: openai ? provider.responses(id) : provider.chat(id),
      system: openai ? ASTRA_INSTRUCTIONS : CHEAPER_INSTRUCTIONS,
      prompt,
      output: Output.object({ schema: CandidateSchema }),
      ...(openai ? {} : { temperature: 0 }),
      onError: ({ error }) => { streamError = error; },
      providerOptions: {
        openai: openai
          ? { store: false, forceReasoning: true, reasoningEffort: 'low', reasoningSummary: 'auto', include: ['reasoning.encrypted_content'], strictJsonSchema: true }
          : { strictJsonSchema: true, reasoningEffort: 'low' },
      },
    });
    const output = await result.output;
    if (!output?.events) return failed(streamError ?? 'no output');
    const usage = await Promise.resolve(result.usage).catch(() => null);
    return { listed: output.events.slice(0, 60), usage: { outcome: 'ok', inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null } };
  } catch (e) {
    return failed(streamError ?? e);
  }
}

/** The page's events as the model lists them, or the reason our own reading step could not run. */
export function textCandidates(pageText: string, url: string, model: ReaderModel = 'astra', meta: ReadMeta = {}): Promise<Reading> {
  const prompt = `URL: ${url}\n\nPAGE TEXT:\n${pageText.slice(0, READER_MAX_CHARS)}`;
  return model === 'deepseek' ? viaDeepseek(prompt, meta) : viaGateway(model, prompt);
}
