/**
 * Checks on one event description as the model wrote it, and the kinds of event (pure). Used by
 * the model ladder: a description that fails a check is written again one rung up. Everything is
 * worked out from the event's own source text and the feed profile's settings passed in; no feed
 * is named. Fact gaps the model cannot fix (no time, no price, no venue) are never failures here.
 */
import { copiesSource, descriptionCutOff, sentences, synopsisFlags, wordCount } from './rules.ts';

const norm = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (s: string) => norm(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);

/** Common small words, enough to tell which language a line is in. */
const STOPWORDS: Record<string, string[]> = {
  pt: ['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'nos', 'nas', 'um', 'uma', 'para', 'com', 'por', 'que', 'os', 'ao', 'aos', 'sem', 'sobre', 'entre', 'o', 'a', 'as'],
  en: ['the', 'of', 'and', 'in', 'at', 'for', 'with', 'by', 'on', 'from', 'to', 'an', 'is', 'are', 'this', 'that'],
  es: ['el', 'la', 'los', 'las', 'de', 'del', 'y', 'en', 'con', 'para', 'por', 'una', 'un', 'que', 'al'],
  fr: ['le', 'la', 'les', 'de', 'du', 'des', 'et', 'en', 'avec', 'pour', 'par', 'une', 'un', 'au', 'aux', 'sur'],
  de: ['der', 'die', 'das', 'und', 'im', 'mit', 'von', 'zu', 'fur', 'ein', 'eine', 'den', 'dem', 'auf'],
};
const base = (lang: string) => lang.slice(0, 2).toLowerCase();

/** The likeliest language of a text among `among` (two-letter codes), or null when it can't be told. */
export function guessLanguage(text: string, among: readonly string[] = Object.keys(STOPWORDS)): string | null {
  const w = words(text);
  let best: string | null = null;
  let bestN = 0;
  for (const lang of new Set(among.map(base))) {
    const set = STOPWORDS[lang];
    if (!set) continue;
    const n = w.filter((x) => set.includes(x)).length;
    if (n > bestN) { best = lang; bestN = n; }
  }
  return bestN >= 2 || (bestN === 1 && w.length <= 6) ? best : null;
}

/**
 * True when the title is a phrase in one of the feed's languages other than English, the feed also
 * writes in English, and the source gives no other-language title: an English title is then expected.
 * A bare name (no small words) is never translated.
 */
export function needsOtherTitle(title: string, languages: readonly string[], sourceSubtitle?: string | null): boolean {
  if (sourceSubtitle?.trim() || languages.length < 2 || !languages.some((l) => base(l) === 'en')) return false;
  const others = languages.map(base).filter((l) => l !== 'en' && STOPWORDS[l]);
  const w = words(title);
  // A small word that English shares ("a", "o" as initials aside) doesn't count
  return others.some((l) => w.filter((x) => x.length > 1 && STOPWORDS[l]!.includes(x) && !STOPWORDS['en']!.includes(x)).length >= 1) && w.length >= 3;
}

export interface WriterEvent { title: string; description?: string | null; festival?: string | null; source_subtitle?: string | null }

/** Kinds of event, known before it is written. */
export function writerKinds(e: WriterEvent, languages: readonly string[], sourceText: string): string[] {
  const kinds = [languages.length >= 2 ? 'languages:2+' : 'languages:1'];
  if (needsOtherTitle(e.title, languages, e.source_subtitle)) kinds.push('needs_other_title');
  const n = wordCount(e.description ?? '');
  kinds.push(n < 40 ? 'source:very_short' : n > 200 ? 'source:long' : 'source:normal');
  if (descriptionCutOff(e.description)) kinds.push('source:cut_off');
  if (e.festival?.trim() || /\b(festival|season|temporada|ciclo)\b/.test(norm(sourceText))) kinds.push('festival');
  const src = guessLanguage(e.description || e.title, languages.length ? [...languages, 'en'] : undefined);
  if (src && languages[0] && src !== base(languages[0])) kinds.push('source_in_other_language');
  return kinds;
}

const MONTHS_DAYS = new Set(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']);

/**
 * Details in a synopsis that the source does not hold: a number, or a capitalised name inside a
 * sentence. A translated name ("Lisbon" for "Lisboa", "Portuguese" for "português") shares its
 * opening letters with a source word and is let through; `allowed` holds the event's own dates.
 * `names` false = numbers only, for a synopsis in another language than its source, where place
 * and institution names are properly translated ("Orquestra" → "Orchestra", "Igreja" → "Church").
 */
export function addedDetails(synopsis: string, sourceText: string, allowed: readonly string[] = [], names = true): string[] {
  const src = words(sourceText);
  const srcSet = new Set(src);
  const ok = new Set(allowed.flatMap((a) => a.match(/\d+/g) ?? []).map((n) => String(Number(n))));
  const srcNumbers = new Set((norm(sourceText).match(/\d+/g) ?? []).map((n) => String(Number(n))));
  const out: string[] = [];
  for (const n of synopsis.match(/\d+/g) ?? []) {
    const v = String(Number(n));
    if (!srcNumbers.has(v) && !ok.has(v)) out.push(n);
  }
  for (const sentence of names ? sentences(synopsis) : []) {
    const tokens = sentence.split(/\s+/).filter(Boolean);
    tokens.forEach((raw, i) => {
      const word = raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
      // Skip the sentence's first word, and a word after an opening bracket or quote mark
      if (i === 0 || !word || !/^\p{Lu}\p{Ll}{2,}/u.test(word)) return;
      const w = norm(word).replace(/[^a-z]/g, '');
      if (w.length < 3 || srcSet.has(w) || MONTHS_DAYS.has(w)) return;
      if (src.some((s) => s.length >= 3 && s.slice(0, 3) === w.slice(0, 3))) return;
      out.push(word);
    });
  }
  return [...new Set(out)];
}

/** The last word before a source's cut-off ("Tacita Dea…"), when that fragment is not a whole word elsewhere in the source. */
export function cutOffFragment(description: string | null | undefined): string | null {
  if (!descriptionCutOff(description)) return null;
  const d = (description ?? '').trim().replace(/(\.\.\.|…)\s*$/, '');
  if (/[\s.,;:!?)]$/.test(d)) return null; // stopped between words
  const frag = d.split(/\s+/).pop()?.replace(/^[^\p{L}]+/u, '') ?? '';
  // Only a name matters: a cut-off ordinary word reads as a typo, a cut-off name reads as a fact
  if (frag.length < 3 || !/^\p{Lu}/u.test(frag)) return null;
  const f = norm(frag);
  const elsewhere = words(d.slice(0, d.length - frag.length));
  return elsewhere.includes(f) ? null : frag;
}

export interface WriterOutput {
  synopsis: Record<string, string>;
  subtitle: { text: string | null; copied_from_source: boolean };
  festival: string | null;
}
export interface WriterCheckContext {
  event: WriterEvent;
  languages: readonly string[];
  sourceText: string;
  eventDate: string;
  endDate?: string | null;
  postDate: string;
  /** Languages (or 'subtitle') the owner has edited: their text stands, so the model's is not judged. */
  edited?: ReadonlySet<string>;
}

const flat = (s: string | null | undefined) => norm(s).replace(/[^a-z0-9]+/g, ' ').trim();
const inSource = (v: string | null | undefined, source: string) => Boolean(v && flat(v) && ` ${flat(source)} `.includes(` ${flat(v)} `));

/** Names of the checks this description fails; empty = passes. */
export function writerCheckFailures(out: WriterOutput, ctx: WriterCheckContext): string[] {
  const failed: string[] = [];
  const frag = cutOffFragment(ctx.event.description);
  const sourceLang = guessLanguage(ctx.event.description || ctx.sourceText);
  for (const lang of ctx.languages) {
    if (ctx.edited?.has(lang)) continue;
    const text = out.synopsis?.[lang] ?? '';
    failed.push(...synopsisFlags(text, lang, { sourceText: ctx.sourceText, eventDate: ctx.eventDate, postDate: ctx.postDate }));
    if (!text.trim()) continue;
    const added = addedDetails(text, ctx.sourceText, [ctx.eventDate, ctx.endDate ?? '', ctx.postDate], !sourceLang || sourceLang === base(lang));
    if (added.length) failed.push(`Added detail (${base(lang).toUpperCase()}): ${added.slice(0, 3).join(', ')}`);
    if (frag && new RegExp(`(^|[^\\p{L}])${frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(text)) failed.push(`Cut-off name carried over (${base(lang).toUpperCase()})`);
  }
  if (out.festival && !inSource(out.festival, ctx.sourceText)) failed.push('Festival not in source');
  if (!ctx.edited?.has('subtitle') && needsOtherTitle(ctx.event.title, ctx.languages, ctx.event.source_subtitle) && !out.subtitle?.text?.trim()) failed.push('Other-language title missing');
  return [...new Set(failed)];
}

/** Facts that differ between two descriptions of one event (the top rung beside a cheaper one). */
export function writerSampleDifferences(accepted: WriterOutput & { age_limit?: string | null }, top: WriterOutput & { age_limit?: string | null }): string[] {
  const d: string[] = [];
  if (norm(accepted.festival) !== norm(top.festival)) d.push('festival');
  if (norm(accepted.age_limit) !== norm(top.age_limit)) d.push('age_limit');
  if (Boolean(accepted.subtitle?.text?.trim()) !== Boolean(top.subtitle?.text?.trim())) d.push('subtitle');
  return d;
}

export { copiesSource };
