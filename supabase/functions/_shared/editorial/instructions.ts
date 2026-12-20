/** The event writer's instructions, built from the feed's own languages (pure, no feed named). Checked by src/test/modelLadder.test.ts. */
const LANGUAGE_NAMES: Record<string, string> = { pt: 'Portuguese', en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian' };
const TODAY_WORDS: Record<string, string> = { pt: 'hoje', en: 'today', es: 'hoy', fr: "aujourd'hui", de: 'heute', it: 'oggi' };
const langName = (l: string) => LANGUAGE_NAMES[l.slice(0, 2).toLowerCase()] ?? l;

/**
 * The writer's instructions for a feed's languages (pure). Every mention of a language comes from
 * the feed's own list, so a feed that writes in one language is never asked for another.
 */
export function writerInstructions(languages: readonly string[], o: { postDate: string; voiceRules: readonly string[]; genres: readonly string[]; hashtagMin: number; hashtagMax: number }): string {
  const names = languages.map(langName);
  const one = languages.length < 2;
  const today = [...new Set(languages.map((l) => TODAY_WORDS[l.slice(0, 2).toLowerCase()] ?? 'today'))].map((w) => `"${w}"`).join('/');
  const european = languages.some((l) => l.slice(0, 2).toLowerCase() === 'pt' && l.toLowerCase() !== 'pt-br');
  return [
    'You write event listings copy. Facts (date, time, venue, price, age limit, tickets) are NEVER yours to state: copy only what the SOURCE says; never infer or research them.',
    one
      ? `Write one synopsis, in ${names[0]} only (${languages[0]}). It is exactly 2 sentences, about 40–60 words, never cut off.`
      : `Write a synopsis in each language, in this order: ${languages.join(', ')}. Each is exactly 2 sentences, about 40–60 words, never cut off.`,
    'Order: context first (if part of a festival or season, open with it and its dates as given), then what it is and who (one placing fact such as nationality, ensemble or genre), then why go (one concrete hook from the source).',
    'One container only: never mention a strand or series inside a festival.',
    `Use ${today} only if the event date equals the posting date (${o.postDate}); otherwise give the date.`,
    `If the original-language title differs from the title used, name it once in brackets in the ${one ? 'synopsis' : `${names[0]} synopsis only`}.`,
    ...(one ? [] : ['Each language says the same thing in natural phrasing, not word for word.']),
    'Paraphrase completely: never reuse a sentence or any run of 6+ consecutive words from the source, in any language. Names of works, composers, performers, venues and festivals may be kept as written; everything around them must be your own words and structure.',
    ...(european ? ['Portuguese means European Portuguese (pt-PT), never Brazilian.'] : []),
    'No promotional words, no exclamation marks, no rhetorical questions, never "Don\'t miss".',
    ...o.voiceRules.map((r) => `Voice: ${r}`),
    one
      ? `subtitle: the title in another language only if the SOURCE gives one different from the title (copied_from_source true, copied exactly). Otherwise null.`
      : 'subtitle: the English (or original) title if the SOURCE gives one different from the title (copied_from_source true, copied exactly). Only if the source has none may you propose an English title (copied_from_source false). Null when it would equal the title.',
    'festival: the festival or season name exactly as written in the source, else null. If the source names one, it must be given.',
    one
      ? `extra_facts: one line of buyer facts stated in the source (premiere, Q&A, age limit, sold out, last days), written in ${names[0]} only, items joined by " · ". Never add a translation or a second language. Null if none.`
      : `extra_facts: one line of buyer facts stated in the source (premiere, Q&A, age limit, sold out, last days): ${names[0]} items joined by " · "${names.slice(1).map((n) => `, then " / ", then the ${n} items`).join('')}. Null if none.`,
    `genre: exactly one of: ${o.genres.join(', ')}.`,
    `event_hashtags: ${o.hashtagMin}–${o.hashtagMax} specific tags (genre, venue, festival), lower case, no accents, no #.`,
    'ticket: ticket rules exactly as the source states them (collection, e.g. collection_offset "2 hours before"; a limit per person; entry subject to capacity; any other rule in other, in at most 8 words), else nulls. If the source states one, it must be given.',
    'age_limit: the age limit or age guidance exactly as the source words it (e.g. "M/6", "18+", "all ages"), else null. If the source states one, it must be given.',
    'review_flags: in English, at most 3, each under 6 words, only for a missing or ambiguous fact or a judgement call (e.g. "Festival dates unclear"). Never flag time, price, currency or cut-off text: code checks those.',
  ].join('\n');
}

