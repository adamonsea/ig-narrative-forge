/** Read-only ingestion probe. No storage, UI or credentials; adapters provide bounded safe reads. */
export const HEAL_LIMITS = { perDay: 1, perWeek: 3, backoffDays: 7, firecrawlPerAttempt: 1, firecrawlPerDay: 10, reads: 16 } as const;
export interface SourceItem { url: string; title: string; body: string; publishedAt: string | null }
export interface SourceRead { outcome: 'connected' | 'partial' | 'unreadable'; url: string; method: 'rss' | 'html' | 'sitemap' | 'jsonld' | 'firecrawl' | 'none'; items: SourceItem[]; events: boolean; tried: string[]; rssUrl: string | null }
export interface ReadAdapter { read: (url: string) => Promise<string>; page: (html: string, url: string) => { items: SourceItem[]; links: string[] }; firecrawl?: ((url: string) => Promise<string | null>) | undefined; accept?: ((item: SourceItem) => boolean) | undefined; now?: number | undefined }
const DAY = 86400000;
const plain = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const value = (b: string, tag: string) => b.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1] ?? '';
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1] ?? '';
export function sameHost(a: string, b: string): boolean {
  try { return new URL(a).hostname.replace(/^www\./, '') === new URL(b).hostname.replace(/^www\./, ''); } catch { return false; }
}
export function resolveLink(link: string, base: string): string | null {
  try { const u = new URL(link.replace(/&amp;/g, '&').trim(), base); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href.split('#')[0] ?? null : null; } catch { return null; }
}
export function parseFeed(xml: string, base: string): SourceItem[] {
  return (xml.match(/<(?:item|entry)[\s>][\s\S]*?<\/(?:item|entry)>/gi) ?? []).map(b => {
    const tag = (b.match(/<link\b[^>]*>/gi) ?? []).find(t => !/rel=["'](?:self|enclosure)["']/i.test(t));
    const url = resolveLink(value(b, 'link') || (tag ? attr(tag, 'href') : ''), base);
    return { url: url ?? '', title: plain(value(b, 'title')), body: plain(value(b, 'content:encoded') || value(b, 'content') || value(b, 'description') || value(b, 'summary')), publishedAt: plain(value(b, 'pubDate') || value(b, 'published') || value(b, 'updated')) || null };
  }).filter(i => i.url && i.title).slice(0, 30);
}
export function feedLinks(html: string, base: string): string[] {
  return [...new Set((html.match(/<(?:link|a)\b[^>]*>/gi) ?? []).filter(t => /rss|atom|rel=["']alternate["']/i.test(t)).map(t => resolveLink(attr(t, 'href'), base)).filter((u): u is string => !!u && sameHost(u, base)))];
}
export function looksLikeEvents(html: string, url: string): boolean {
  return /"@type"\s*:\s*"(?:Event|MusicEvent|TheaterEvent|Festival)"/i.test(html) || /(?:\/events?\/|\/whats-on\/|sitemap[^\s]*event)/i.test(url) || ((html.match(/(?:startDate|Add to calendar|Book tickets)/gi) ?? []).length >= 3);
}
export function selectReadable(results: SourceRead[]): SourceRead | null {
  const rank = (r: SourceRead) => r.items.filter(i => i.body.split(/\s+/).length >= 100).length * 100 + r.items.length + (r.method === 'rss' ? 1 : 0);
  return results.filter(r => r.items.length).sort((a,b) => rank(b)-rank(a))[0] ?? null;
}
export function canHeal(times: number[], now: number): boolean {
  const lastThree = [...times].sort((a,b) => b-a).slice(0,3);
  if (lastThree.length === 3 && (lastThree[0] ?? 0) - (lastThree[2] ?? 0) < 7*DAY && now-(lastThree[0] ?? 0) < 7*DAY) return false;
  return !times.some(t => now-t < DAY) && times.filter(t => now-t < 7*DAY).length < 3;
}
/** Headline-only items are credited links, not summaries. Never ask a model to fill missing facts. */
export function headlineSlides(title: string) {
  return [{ slideNumber: 1, content: title, altText: title }];
}
/** At most 16 safe reads and one explicitly budgeted Firecrawl request. Never invent item text. */
export async function readSource(url: string, a: ReadAdapter): Promise<SourceRead> {
  const now = a.now ?? Date.now(); let reads = 0; const tried: string[] = []; const cache = new Map<string,string>(); let events = false; let rssUrl: string | null = null;
  const read = async (u: string) => { if (cache.has(u)) return cache.get(u) ?? ''; if (reads >= HEAL_LIMITS.reads) return ''; reads++; tried.push(u); try { const h = await a.read(u); cache.set(u,h); return h; } catch { return ''; } };
  const clean = (items: SourceItem[]) => [...new Map(items.filter(i => sameHost(i.url,url) && (i.publishedAt === null || !Number.isFinite(Date.parse(i.publishedAt)) || (now-Date.parse(i.publishedAt) <= 30*DAY && Date.parse(i.publishedAt) <= now+DAY)) && (a.accept?.(i) ?? true)).map(i=>[i.url,i])).values()].slice(0,30);
  const result = (u: string, method: SourceRead['method'], items: SourceItem[]): SourceRead => { const good = clean(items); return { outcome: good.some(i=>i.body.split(/\s+/).length>=100) ? 'connected' : good.length ? 'partial' : 'unreadable',url:u,method,items:good,events,tried,rssUrl }; };
  const page = await read(url); events = looksLikeEvents(page,url);
  const origin = new URL(url).origin; const results: SourceRead[] = [];
  const direct = parseFeed(page,url); if (direct.length) { rssUrl=url; results.push(result(url,'rss',direct)); }
  const candidates = [...feedLinks(page,url), `${origin}/feed/`, `${origin}/rss.xml`, `${origin}/atom.xml`, `${origin}/news/rss`, `${origin}/post/rss.xml`];
  // Discovery happens before page extraction; a working RSS feed wins ties.
  for (const candidate of [...new Set(candidates)].slice(0,6)) {
    if (candidate===url) continue;
    const items=parseFeed(await read(candidate),candidate);
    if(items.length){ rssUrl=candidate;results.push(result(candidate,'rss',items)); break; }
  }
  const pageItems = a.page(page,url); results.push(result(url,'html',pageItems.items));
  // If RSS is thin, test real article bodies. Bound to three reads, no writes.
  const best = selectReadable(results);
  if(best){
    for(const item of best.items.slice(0,3)) { if(item.body.split(/\s+/).length>=100) continue; const h=await read(item.url); const full=a.page(h,item.url).items.find(i=>i.url===item.url); if(full?.body && full.body.split(/\s+/).length>=100) item.body=full.body; }
    if(best.items.some(i=>i.body.split(/\s+/).length>=100)) return {...best,outcome:'connected',events,tried,rssUrl};
  }
  // Follow only a bounded, on-site sitemap index and on-site news links.
  const robots=await read(`${origin}/robots.txt`);
  const maps=[...(robots.match(/^\s*Sitemap:\s*(\S+)/gmi)??[]).map(s=>s.replace(/^\s*Sitemap:\s*/i,'')),`${origin}/news-sitemap.xml`,`${origin}/sitemap.xml`];
  for(const map of [...new Set(maps)].filter(u=>sameHost(u,url)).slice(0,3)) {
    const xml=await read(map); let blocks=xml.match(/<url[\s>][\s\S]*?<\/url>/gi)??[];
    if(!blocks.length){ const child=(xml.match(/<loc>\s*([^<]+)/i)?.[1]??'').trim(); if(child&&sameHost(child,url)){ const h=await read(child);blocks=h.match(/<url[\s>][\s\S]*?<\/url>/gi)??[]; } }
    const links=clean(blocks.map(b=>({url:resolveLink(value(b,'loc'),map)??'',title:plain(value(b,'news:title')),body:'',publishedAt:plain(value(b,'news:publication_date')||value(b,'lastmod'))||null}))).filter(i=>! /\/(tag|category|author)\//i.test(i.url));
    const items:SourceItem[]=[];
    for(const i of links.slice(0,3)){ const h=await read(i.url); const found=a.page(h,i.url).items.find(x=>x.url===i.url); if(found)items.push(found); }
    if(items.length) {results.push(result(map,'sitemap',items));break;}
  }
  // A moved feed can point to a news section; never leave the source's host.
  for(const u of [...pageItems.links.filter(u=>/\/(news|blog|press|magazine)(\/|$)/i.test(u)),`${origin}/news`].filter(u=>sameHost(u,url)).slice(0,2)){
    const h=await read(u); const r=result(u,'html',a.page(h,u).items); if(r.items.length)results.push(r);
  }
  let picked=selectReadable(results);
  if (picked && picked.outcome !== 'connected') {
    for (const item of picked.items.slice(0,3)) {
      const h = await read(item.url);
      const full = a.page(h,item.url).items.find(i => i.url === item.url);
      if (full && full.body.split(/\s+/).length >= 100) item.body = full.body;
    }
    if (picked.items.some(i => i.body.split(/\s+/).length >= 100)) picked = { ...picked, outcome: 'connected' };
  }
  if(picked?.outcome==='connected')return {...picked,events,tried,rssUrl};
  if(a.firecrawl){tried.push('firecrawl');try {const h=await a.firecrawl(url);if(h){events ||= looksLikeEvents(h,url);results.push(result(url,'firecrawl',a.page(h,url).items));}}catch{/* truthful unreadable result */}}
  picked=selectReadable(results);
  return picked ? {...picked,events,tried,rssUrl} : {outcome:'unreadable',url,method:'none',items:[],events,tried,rssUrl};
}

/** Repair only after repeated failures. One bad read never overrules a source that works on schedule.
 *  runs: this source's recent gather runs, newest first ({ok}: found links or stored something). The current failed run is not included. */
export const REPAIR_AFTER_FAILURES = 3;
export function shouldRepair(runs: { ok: boolean; at: number }[], now: number): boolean {
  if (runs.some((r) => r.ok && now - r.at < 24 * 3600_000)) return false; // working in the last day
  let fails = 1; // the run that just failed
  for (const r of runs) { if (r.ok) break; fails++; }
  return fails >= REPAIR_AFTER_FAILURES;
}
