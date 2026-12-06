/** A readable feed containing only dated, old items is quiet, not broken. */
export function isQuietRssRead(dates: string[], errors: string[], now: number, maxAgeDays: number): boolean {
  if (dates.length === 0 || errors.length > 0) return false;
  const cutoff = now - maxAgeDays * 86400000;
  return dates.every(date => date.trim() !== '' && Number.isFinite(Date.parse(date)) && Date.parse(date) < cutoff);
}