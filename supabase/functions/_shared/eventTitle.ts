/** One presentation rule for event names on every Curatr surface. */

/**
 * Turn an all-capital event name into sentence case. Mixed-case names keep
 * their proper nouns and acronyms; only the first letter is capitalised.
 */
export function eventHeadline(raw: string): string {
  const title = raw.trim();
  if (!title) return title;
  const allCapitals = title === title.toUpperCase() && title !== title.toLowerCase();
  const sentence = allCapitals ? title.toLowerCase() : title;
  return sentence.replace(/\p{L}/u, (letter) => letter.toUpperCase());
}

/** Normalise rows at shared read/write boundaries, including previously stored rows. */
export function withEventHeadline<T extends { title: string }>(event: T): T {
  return { ...event, title: eventHeadline(event.title) };
}

export function withEventHeadlines<T extends { title: string }>(events: T[]): T[] {
  return events.map(withEventHeadline);
}
