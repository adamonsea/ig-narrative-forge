/** One presentation rule for event names on every Curatr surface. */

const CONNECTING_WORDS = new Set([
  'a', 'à', 'an', 'and', 'as', 'at', 'au', 'aux', 'but', 'by', 'de', 'da', 'do', 'das', 'dos',
  'e', 'em', 'for', 'from', 'in', 'into', 'na', 'no', 'nas', 'nos', 'nor',
  'o', 'of', 'on', 'or', 'os', 'para', 'per', 'por', 'the', 'to', 'via',
  'vs', 'with',
]);

const WORD = /\p{L}[\p{L}\p{M}'’]*/gu;
const capitalise = (word: string) => word.replace(/^\p{L}/u, (letter) => letter.toUpperCase());

/** Standard title capitalisation restores names and titled works lost in all-capital listings. */
function eventTitleCapitals(title: string): string {
  const lower = title.toLowerCase();
  const words = Array.from(lower.matchAll(WORD));
  let result = '';
  let cursor = 0;

  words.forEach((match, index) => {
    const word = match[0];
    const offset = match.index ?? cursor;
    const followsBreak = /[:;!?–—]\s*["'“‘(]*$/u.test(lower.slice(0, offset));
    const keepSmall = CONNECTING_WORDS.has(word) && index > 0 && index < words.length - 1 && !followsBreak;
    result += lower.slice(cursor, offset) + (keepSmall ? word : capitalise(word));
    cursor = offset + word.length;
  });

  return result + lower.slice(cursor);
}

/** Mixed-case names keep their original proper nouns and acronyms. */
export function eventHeadline(raw: string): string {
  const title = raw.trim();
  if (!title) return title;
  const allCapitals = title === title.toUpperCase() && title !== title.toLowerCase();
  const normalised = allCapitals ? eventTitleCapitals(title) : title;
  return normalised.replace(/\p{L}/u, (letter) => letter.toUpperCase());
}

/** Normalise rows at shared read/write boundaries, including previously stored rows. */
export function withEventHeadline<T extends { title: string }>(event: T): T {
  return { ...event, title: eventHeadline(event.title) };
}

export function withEventHeadlines<T extends { title: string }>(events: T[]): T[] {
  return events.map(withEventHeadline);
}
