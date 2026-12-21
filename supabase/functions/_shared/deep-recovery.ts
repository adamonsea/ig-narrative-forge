/**
 * Deep recovery: only runs when the normal scraping path produced no articles.
 *
 * Safety contract:
 *  - Never called unless the existing pipeline already returned zero articles.
 *  - Never throws; on any error it returns a zero result and the caller carries
 *    on with its existing behaviour exactly as before.
 *  - Stores articles through the same storeArticles path as every other method,
 *    so relevance, age, duplicate and quality rules all still apply.
 *  - AI extraction is capped per run and by a project-wide daily budget.
 *  - A page is paid for at most once per feed (`paidReadGate.ts`): pages the feed holds or has
 *    already read are skipped, pages its rules could never keep are not read, and text another
 *    feed already paid for is reused. Every paid read is remembered in `source_page_reads`.
 */

import { discoverArticleUrls } from './discovery-fallback.ts';
import { extractArticleWithAi } from './ai-page-extractor.ts';
import { aiPagesUsedToday } from './scrape-run-logger.ts';
import { choosePaidReads, type PageMemory } from './paidReadGate.ts';

const DAILY_AI_PAGE_BUDGET = 200;

export interface DeepRecoveryResult {
  stored: number;
  method: string | null;
  methodsTried: string[];
  urlsDiscovered: number;
  urlsNew: number;
  aiPagesUsed: number;
  /** Pages were found but none needed a paid read (held, already read, or ruled out): a quiet run, not a failure. */
  quiet?: boolean;
  /** Why found pages were not paid for. */
  skipped?: { already_held: number; already_read: number; ruled_out: number; reused: number };
  error?: string;
}

const EMPTY: DeepRecoveryResult = {
  stored: 0,
  method: null,
  methodsTried: [],
  urlsDiscovered: 0,
  urlsNew: 0,
  aiPagesUsed: 0,
};

export async function attemptDeepRecovery(
  supabase: any,
  dbOps: { storeArticles: (...args: any[]) => Promise<any> },
  params: {
    sourceUrl: string;
    sourceId: string;
    sourceName: string;
    topicId: string;
    maxAgeDays: number;
    scrapingConfig?: Record<string, any>;
    maxAiPages?: number;
  },
): Promise<DeepRecoveryResult> {
  const config = params.scrapingConfig || {};
  if (config.skip_deep_recovery === true) return EMPTY;

  try {
    // 1. Discover candidate URLs (sitemaps, then JSON-LD)
    const discovery = await discoverArticleUrls(params.sourceUrl, {
      maxAgeDays: params.maxAgeDays,
      limit: 10,
    });

    // Attribution guard: only keep URLs on the source's own domain. Some
    // publishers share one sitemap across a group of titles, and stories must
    // stay attributed to the publication they actually came from.
    const registrable = (raw: string): string => {
      try {
        const host = new URL(raw).hostname.replace(/^www\./, '').toLowerCase();
        const parts = host.split('.');
        return parts.length > 2 ? parts.slice(-3).join('.') : host;
      } catch {
        return '';
      }
    };
    const sourceDomain = registrable(params.sourceUrl);
    const onDomain = discovery.urls.filter(u => registrable(u.url) === sourceDomain);
    if (onDomain.length !== discovery.urls.length) {
      console.log(
        `🧭 Deep recovery dropped ${discovery.urls.length - onDomain.length} off-domain URL(s) for ${params.sourceName}`,
      );
    }
    discovery.urls = onDomain;

    if (discovery.urls.length === 0) {
      return { ...EMPTY, methodsTried: discovery.methodsTried, error: discovery.error };
    }

    console.log(
      `🧭 Deep recovery for ${params.sourceName}: ${discovery.urls.length} candidate URL(s) via ${discovery.method}`,
    );

    // 2. Never pay twice: leave out pages this feed holds or has already read, and pages its rules could never keep
    const candidateUrls = discovery.urls.map(u => u.url);
    const [{ data: shared }, { data: memory }, { data: feed }, { data: src }] = await Promise.all([
      supabase.from('shared_article_content').select('id, url, title, body, author, published_at, image_url, image_credit, word_count').in('url', candidateUrls),
      supabase.from('source_page_reads').select('url, outcome, tries, read_at').eq('topic_id', params.topicId).in('url', candidateUrls),
      supabase.from('topics').select('keywords, negative_keywords').eq('id', params.topicId).maybeSingle(),
      supabase.from('content_sources').select('feed_url').eq('id', params.sourceId).maybeSingle(),
    ]);
    const sharedRows: any[] = shared || [];
    const { data: links } = sharedRows.length
      ? await supabase.from('topic_articles').select('shared_content_id').eq('topic_id', params.topicId).in('shared_content_id', sharedRows.map((r) => r.id))
      : { data: [] };
    const linked = new Set((links || []).map((l: any) => l.shared_content_id));
    const held = new Set<string>(sharedRows.filter((r) => linked.has(r.id)).map((r) => r.url));
    const remembered = new Map<string, PageMemory>((memory || []).map((m: any) => [m.url, m]));
    const gate = choosePaidReads(discovery.urls, held, remembered, {
      feedUrl: src?.feed_url ?? params.sourceUrl, negativeKeywords: feed?.negative_keywords ?? [], keywords: feed?.keywords ?? [], trusted: config.trust_content_relevance === true,
    }, Date.now());
    const skipped = { already_held: gate.held, already_read: gate.remembered, ruled_out: gate.ruledOut, reused: 0 };
    if (gate.held || gate.remembered || gate.ruledOut) {
      console.log(`🧭 Deep recovery for ${params.sourceName}: ${gate.held} held, ${gate.remembered} already read, ${gate.ruledOut} ruled out before paying, ${gate.read.length} to read`);
    }

    if (gate.read.length === 0) {
      return {
        ...EMPTY,
        method: discovery.method,
        methodsTried: discovery.methodsTried,
        urlsDiscovered: discovery.urls.length,
        quiet: true,
        skipped,
      };
    }

    // 3. AI extraction, capped per run and per day. Text another feed already paid for is reused, not read again.
    const perRunCap = Math.max(0, Math.min(params.maxAiPages ?? 3, 5));
    let budgetLeft = perRunCap;
    if (budgetLeft > 0) {
      const usedToday = await aiPagesUsedToday(supabase);
      budgetLeft = Math.max(0, Math.min(budgetLeft, DAILY_AI_PAGE_BUDGET - usedToday));
      if (budgetLeft === 0) {
        console.log(`💸 Deep recovery: daily AI extraction budget reached, skipping ${params.sourceName}`);
      }
    }

    const articles: any[] = [];
    const paid: string[] = [];
    const unreadable: string[] = [];
    let aiPagesUsed = 0;
    for (const candidate of gate.read) {
      const have = sharedRows.find((r) => r.url === candidate.url && String(r.body || '').split(/\s+/).length >= 100);
      if (have) {
        skipped.reused++;
        paid.push(candidate.url);
        articles.push({
          title: have.title, body: have.body, author: have.author || undefined, published_at: have.published_at || candidate.publishedAt || undefined,
          source_url: have.url, image_url: have.image_url || undefined, image_credit: have.image_credit || undefined,
          word_count: have.word_count || String(have.body).split(/\s+/).length, language: 'en',
        });
        continue;
      }
      if (aiPagesUsed >= budgetLeft) continue;
      const extracted = await extractArticleWithAi(candidate.url, { topicId: params.topicId, sourceId: params.sourceId });
      aiPagesUsed++;
      if (!extracted) { unreadable.push(candidate.url); continue; }
      paid.push(candidate.url);
      // Filed under the address we asked for, so the page is recognised next time
      {
        articles.push({
          title: extracted.title,
          body: extracted.body,
          author: extracted.author || undefined,
          published_at: extracted.published_at || candidate.publishedAt || undefined,
          source_url: extracted.source_url,
          image_url: extracted.image_url || undefined,
          image_credit: extracted.image_credit || undefined,
          word_count: extracted.body.split(/\s+/).length,
          language: 'en',
        });
      }
    }

    /** Remember each paid read, so the same page is never paid for again by this feed. */
    const remember = async (keptUrls: Set<string>) => {
      const now = new Date().toISOString();
      const rows = [
        ...paid.map((url) => ({ url, outcome: keptUrls.has(url) ? 'kept' : 'dropped', tries: 1 })),
        ...unreadable.map((url) => ({ url, outcome: 'unreadable', tries: (Number(remembered.get(url)?.tries) || 0) + 1 })),
      ].map((r) => ({ ...r, topic_id: params.topicId, source_id: params.sourceId, read_at: now }));
      if (!rows.length) return;
      const { error } = await supabase.from('source_page_reads').upsert(rows, { onConflict: 'topic_id,url' });
      if (error) console.warn(`(non-fatal) could not remember paid reads: ${error.message}`);
    };

    if (articles.length === 0) {
      await remember(new Set());
      return {
        ...EMPTY,
        method: discovery.method,
        methodsTried: [...discovery.methodsTried, 'ai-extract'],
        urlsDiscovered: discovery.urls.length,
        urlsNew: gate.read.length,
        aiPagesUsed,
        skipped,
      };
    }

    // 4. Store through the standard path so all existing rules still apply
    const storeResult = await dbOps.storeArticles(
      articles,
      params.topicId,
      params.sourceId,
      params.maxAgeDays,
      config,
    );

    const stored = storeResult?.articlesStored || 0;
    const { data: nowShared } = await supabase.from('shared_article_content').select('id, url').in('url', paid);
    const { data: nowLinks } = (nowShared || []).length
      ? await supabase.from('topic_articles').select('shared_content_id').eq('topic_id', params.topicId).in('shared_content_id', (nowShared || []).map((r: any) => r.id))
      : { data: [] };
    const keptIds = new Set((nowLinks || []).map((l: any) => l.shared_content_id));
    await remember(new Set<string>((nowShared || []).filter((r: any) => keptIds.has(r.id)).map((r: any) => r.url)));
    console.log(`🧭 Deep recovery stored ${stored} article(s) for ${params.sourceName}`);

    return {
      stored,
      method: `${discovery.method}+ai-extract`,
      methodsTried: [...discovery.methodsTried, 'ai-extract'],
      urlsDiscovered: discovery.urls.length,
      urlsNew: gate.read.length,
      aiPagesUsed,
      skipped,
    };
  } catch (error) {
    console.warn(
      `(non-fatal) deep recovery failed for ${params.sourceName}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { ...EMPTY, error: error instanceof Error ? error.message : String(error) };
  }
}
