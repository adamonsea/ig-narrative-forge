/**
 * Which Desk stories get their slide text loaded, and in what order.
 *
 * Every story the Desk lists gets its words: the list order follows the
 * original source date, so a story written today from an older article sits
 * far down and would otherwise open with an empty Words section. Stories
 * waiting on the owner go first so their text arrives soonest.
 */
const WAITING = new Set(["draft", "ready"]);

export function slidePrefetchIds(stories: { id: string; status?: string | null }[]): string[] {
  const waiting: string[] = [];
  const rest: string[] = [];
  for (const s of stories) (WAITING.has(s.status ?? "") ? waiting : rest).push(s.id);
  return [...waiting, ...rest];
}
