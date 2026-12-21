/**
 * The gate in front of every paid page read (pure rules). A page is paid for at most once per
 * feed: pages the feed already holds, and pages already read and dropped, are never read again.
 * Before paying, the link and headline are tested against rules the feed already applies after
 * reading, and only those that could never be kept are left out, so nothing that would have been
 * kept is lost. Likely matches are read first. No feed or source knowledge: all passed in.
 * Checked by src/test/paidReadGate.test.ts.
 */
import { outsideNetworkSection, mentionsTerm } from './lookout.ts';

export const PAGE_MEMORY = {
  /** A page read and kept or dropped is not paid for again within this many days. */
  days: 30,
  /** A page that could not be read is tried again after this many hours... */
  retryHours: 24,
  /** ...this many times in all, then left alone like a dropped page. */
  maxTries: 2,
} as const;

export interface PageCandidate { url: string; title?: string | null; publishedAt?: string | null }
export interface GateContext { feedUrl?: string | null; negativeKeywords?: readonly string[] | null; keywords?: readonly string[] | null; /** the owner trusts everything from this source: its stories skip the feed's word rules */ trusted?: boolean }
export interface PageMemory { outcome: string; tries?: number | null; read_at: string }

/** Why this page can never be kept by this feed, or null when it might be. Mirrors the checks made after reading. */
export function cannotBeKept(c: PageCandidate, ctx: GateContext): 'other_section' | 'negative_keyword' | null {
  if (outsideNetworkSection(c.url, ctx.feedUrl)) return 'other_section';
  // A trusted source's stories are kept whatever their words, so only untrusted sources are tested on the headline.
  const title = ctx.trusted ? '' : (c.title ?? '').toLowerCase();
  if (title) for (const k of ctx.negativeKeywords ?? []) if (k && k.trim() && title.includes(k.toLowerCase())) return 'negative_keyword';
  return null;
}

/** True while a remembered read still stands. */
export function stillRemembered(m: PageMemory, now: number, s = PAGE_MEMORY): boolean {
  const age = now - Date.parse(m.read_at);
  if (!Number.isFinite(age)) return false;
  if (m.outcome === 'unreadable' && (Number(m.tries) || 1) < s.maxTries) return age < s.retryHours * 3_600_000;
  return age < s.days * 86_400_000;
}

/** How many of the feed's own words the headline or link carries; only used to choose what to read first. */
export function likelyScore(c: PageCandidate, ctx: GateContext): number {
  let slug = '';
  try { slug = decodeURIComponent(new URL(c.url).pathname).replace(/[-_/+]+/g, ' '); } catch { /* not a link */ }
  const text = `${c.title ?? ''} ${slug}`;
  return (ctx.keywords ?? []).filter((k) => k && k.trim().length >= 3 && mentionsTerm(text, k)).length;
}

export interface GateResult<T extends PageCandidate> { read: T[]; held: number; remembered: number; ruledOut: number }

/** What to pay for, likely matches first (otherwise in the order found), and what was left out and why. */
export function choosePaidReads<T extends PageCandidate>(candidates: readonly T[], held: ReadonlySet<string>, memory: ReadonlyMap<string, PageMemory>, ctx: GateContext, now: number): GateResult<T> {
  const out: GateResult<T> = { read: [], held: 0, remembered: 0, ruledOut: 0 };
  for (const c of candidates) {
    if (held.has(c.url)) { out.held++; continue; }
    const m = memory.get(c.url);
    if (m && stillRemembered(m, now)) { out.remembered++; continue; }
    if (cannotBeKept(c, ctx)) { out.ruledOut++; continue; }
    out.read.push(c);
  }
  const scored = out.read.map((c, i) => ({ c, i, s: likelyScore(c, ctx) }));
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  out.read = scored.map((x) => x.c);
  return out;
}
