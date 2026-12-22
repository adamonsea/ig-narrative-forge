import { isSystemCaller } from '../_shared/auth.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.55.0';
import { loadCategoryGate, applyCategoryGate } from '../_shared/category-gate.ts';
import { familySafeVerdict, familySafeReason } from '../_shared/family-safe.ts';
import { getUser, userOwnsTopic } from '../_shared/auth.ts';
import {
  applyNewsValues,
  detectPlaceTier,
  parseNearbyPlaces,
  type NewsValuesConfig,
} from '../_shared/news-values.ts';
import { FEATURES } from '../_shared/parked-features.ts';
import { staleForAutopilot, AUTOPILOT_MAX_AGE_HOURS } from '../_shared/autopilotAge.ts';
import { mayQueueAgain } from '../_shared/requeueRule.ts';


const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface TopicAutomationSettings {
  topic_id: string;
  automation_mode: string;
  auto_simplify_enabled: boolean;
  quality_threshold: number;
}

interface TopicArticle {
  id: string;
  shared_content_id: string;
  content_quality_score: number;
  topic_id: string;
}

/**
 * Locality gate: for regional topics, require at least one strong local anchor
 * (region name, landmark, postcode, organization) in the title or opening of
 * the article. Generic keyword matches alone do NOT qualify a story for
 * automation. Matching is case-insensitive with word-boundary precision.
 * Returns the matched anchor (string) or null if no anchor was found.
 */
function stripBoilerplate(body: string): string {
  return (body || '')
    // Common scraped chrome / nav prefixes
    .replace(/sign in\s+subscribe/gi, ' ')
    .replace(/\bsubscribe\b/gi, ' ')
    // "Published 27th Jun 2026, 18:02 BST" / "Updated ... BST"
    .replace(/\b(published|updated)\b[^.]*?\bbst\b/gi, ' ')
    // Bylines: "By Sam Morton Chief Reporter"
    .replace(/\bby\s+[A-Z][a-z]+\s+[A-Z][a-z]+(\s+[A-Z][a-z]+){0,2}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchLocalityAnchor(title: string, body: string, anchors: string[]): string | null {
  if (!anchors || anchors.length === 0) return 'no-anchors-configured'; // don't block
  const cleanedBody = stripBoilerplate(body).slice(0, 1200);
  const haystack = `${title || ''} ${cleanedBody}`.toLowerCase();
  for (const anchor of anchors) {
    if (!anchor) continue;
    const escaped = anchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(haystack)) return anchor;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Validate service-role authorization (internal function)
  const authHeader = req.headers.get('Authorization');
  const token = authHeader?.replace('Bearer ', '');
  let jwtRole: string | null = null;
  try {
    const payload = token ? JSON.parse(atob(token.split('.')[1])) : null;
    jwtRole = payload?.role;
  } catch {}
  const isSystemRun = await isSystemCaller(req, createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!));

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  // Owner run: a signed-in feed owner (e.g. the new-feed builder) may kick off a
  // first writing pass for ONE feed they own. It is limited to a handful of
  // articles, never touches other feeds and never auto-illustrates (a paid tool).
  // Stories still follow the feed's own publish rules (manual feeds -> drafts).
  let ownerTopicId: string | null = null;
  let ownerLimit = 5;
  if (!isSystemRun) {
    const user = await getUser(req);
    if (!user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    let body: { topicId?: unknown; limit?: unknown } = {};
    try { body = await req.json(); } catch { /* empty body */ }
    const topicId = typeof body.topicId === 'string' ? body.topicId : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(topicId)) {
      return new Response(
        JSON.stringify({ error: 'topicId is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    if (!(await userOwnsTopic(supabase, user.id, topicId))) {
      return new Response(
        JSON.stringify({ error: 'Forbidden' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    ownerTopicId = topicId;
    const requested = typeof body.limit === 'number' ? Math.floor(body.limit) : 5;
    ownerLimit = Math.min(Math.max(requested, 1), 5);
  }

  try {

    const startTime = new Date().toISOString();
    console.log(`🔄 Auto-simplify queue check started at: ${startTime}`);

    // 1. Fetch topics with auto-simplify enabled (including holiday mode)
    let topicSettings: TopicAutomationSettings[] | null = null;
    let settingsError: unknown = null;
    if (ownerTopicId) {
      const { data, error } = await supabase
        .from('topic_automation_settings')
        .select('topic_id, automation_mode, auto_simplify_enabled, quality_threshold')
        .eq('topic_id', ownerTopicId)
        .maybeSingle();
      settingsError = error;
      topicSettings = [{
        topic_id: ownerTopicId,
        automation_mode: data?.automation_mode ?? 'manual',
        auto_simplify_enabled: data?.auto_simplify_enabled ?? false,
        quality_threshold: data?.quality_threshold ?? 60,
      }];
    } else {
      const { data, error } = await supabase
        .from('topic_automation_settings')
        .select('topic_id, automation_mode, auto_simplify_enabled, quality_threshold')
        .in('automation_mode', ['auto_simplify', 'holiday']);
      settingsError = error;
      topicSettings = data as TopicAutomationSettings[] | null;
    }

    if (settingsError) {
      console.error('❌ Error fetching topic settings:', settingsError);
      throw settingsError;
    }

    if (!topicSettings || topicSettings.length === 0) {
      console.log('✨ No topics with auto-simplify enabled');
      return new Response(
        JSON.stringify({ success: true, message: 'No topics with auto-simplify enabled', queued: 0 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`📋 Found ${topicSettings.length} topics with auto-simplify enabled`);

    // Helper: split an array into fixed-size chunks (keeps .in() filters small).
    const chunk = <T,>(arr: T[], size: number): T[][] => {
      const out: T[][] = [];
      for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
      return out;
    };

    // Batched existence lookups: one query per chunk instead of one per article.
    const fetchStoryLinkedIds = async (ids: string[]): Promise<Set<string>> => {
      const found = new Set<string>();
      for (const part of chunk(ids, 200)) {
        const { data } = await supabase
          .from('stories')
          .select('topic_article_id')
          .in('topic_article_id', part);
        for (const row of (data || [])) {
          if (row.topic_article_id) found.add(row.topic_article_id as string);
        }
      }
      return found;
    };

    const fetchActiveQueueIds = async (ids: string[]): Promise<Set<string>> => {
      const found = new Set<string>();
      for (const part of chunk(ids, 200)) {
        const { data } = await supabase
          .from('content_generation_queue')
          .select('topic_article_id')
          .in('topic_article_id', part)
          .in('status', ['pending', 'processing']);
        for (const row of (data || [])) {
          if (row.topic_article_id) found.add(row.topic_article_id as string);
        }
      }
      return found;
    };

    // Items whose last job ended in a deliberate skip (a repeat of a live story, family-safe): already dealt with.
    const fetchHandledIds = async (ids: string[]): Promise<Set<string>> => {
      const found = new Set<string>();
      for (const part of chunk(ids, 200)) {
        const { data } = await supabase
          .from('content_generation_queue')
          .select('topic_article_id')
          .in('topic_article_id', part)
          .eq('status', 'completed')
          .eq('result_data->>skipped', 'true');
        for (const row of (data || [])) {
          if (row.topic_article_id) found.add(row.topic_article_id as string);
        }
      }
      return found;
    };

    // 1b. Orphan recovery: reset 'processed' articles back to 'new' if they have no story and no active queue item
    const topicIdsForRecovery = topicSettings.map((s: TopicAutomationSettings) => s.topic_id);
    for (const tid of topicIdsForRecovery) {
      const { data: orphans } = await supabase
        .from('topic_articles')
        .select('id, import_metadata')
        .eq('topic_id', tid)
        .eq('processing_status', 'processed');

      if (!orphans || orphans.length === 0) continue;

      // Skip parliamentary articles — they have their own pipeline
      const candidateIds = orphans
        .filter((o) => {
          const meta = o.import_metadata as Record<string, unknown> | null;
          return meta?.source !== 'parliamentary_vote' && meta?.source !== 'parliamentary_weekly_roundup';
        })
        .map((o) => o.id as string);

      if (candidateIds.length === 0) continue;

      const [storyLinked, activeQueued, handled] = await Promise.all([
        fetchStoryLinkedIds(candidateIds),
        fetchActiveQueueIds(candidateIds),
        fetchHandledIds(candidateIds),
      ]);

      const orphanIds = candidateIds.filter((id) => mayQueueAgain({
        hasStory: storyLinked.has(id), activeJob: activeQueued.has(id), skippedBefore: handled.has(id),
      }));
      if (orphanIds.length === 0) continue;

      console.log(`🔁 Resetting ${orphanIds.length} orphaned articles from 'processed' to 'new' (topic ${tid})`);
      for (const part of chunk(orphanIds, 200)) {
        await supabase
          .from('topic_articles')
          .update({ processing_status: 'new', held_at: null, held_reason: null })
          .in('id', part);
      }
    }

    let totalQueued = 0;
    const maxPerTopic = ownerTopicId ? ownerLimit : 50;
    const topicsWithNewItems: string[] = [];

    // 2. Pre-fetch topic voice defaults for all topics
    const topicIds = topicSettings.map((s: TopicAutomationSettings) => s.topic_id);
    const { data: topicDefaults } = await supabase
      .from('topics')
      .select('id, default_tone, default_writing_style, audience_expertise, negative_keywords, topic_type, region, landmarks, postcodes, organizations, nearby_places, locality_strength, big_story_override, family_safe')
      .in('id', topicIds);

    const topicDefaultsMap: Record<string, {
      tone?: string;
      writing_style?: string;
      audience_expertise?: string;
      negative_keywords?: string[];
      topic_type?: string;
      region?: string;
      newsValues?: NewsValuesConfig;
      hasAnchors?: boolean;
      family_safe?: boolean;
    }> = {};
    for (const t of (topicDefaults || [])) {
      const newsValues: NewsValuesConfig = {
        region: t.region,
        landmarks: t.landmarks || [],
        postcodes: t.postcodes || [],
        organizations: t.organizations || [],
        nearby_places: parseNearbyPlaces(t.nearby_places),
        locality_strength: t.locality_strength,
        big_story_override: t.big_story_override,
      };
      const hasAnchors = !!(t.region && String(t.region).trim()) ||
        (t.landmarks || []).length > 0 ||
        (t.postcodes || []).length > 0 ||
        (t.organizations || []).length > 0;
      topicDefaultsMap[t.id] = {
        tone: t.default_tone,
        writing_style: t.default_writing_style,
        audience_expertise: t.audience_expertise,
        negative_keywords: t.negative_keywords || [],
        topic_type: t.topic_type,
        region: t.region || '',
        newsValues,
        hasAnchors,
        family_safe: (t as any).family_safe === true,
      };
    }

    // 3. For each topic, find qualifying articles and queue them directly
    for (const settings of topicSettings as TopicAutomationSettings[]) {
      const { topic_id, quality_threshold } = settings;

      console.log(`\n🔍 Processing topic: ${topic_id} (threshold: ${quality_threshold}%)`);

      // Fetch articles that are new and above threshold.
      // IMPORTANT: title/body are JOINED here (not fetched per-row later) so the
      // locality gate always sees real content. A per-row fetch that silently
      // returns null on transient errors was causing valid local stories to be
      // held at random ("intermittent" gate failures).
      // Held articles (locality/category gate) are parked for 24h so they cannot
      // occupy the top of the window forever and starve fresh arrivals.
      const heldRecheckBefore = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

      const { data: articles, error: articlesError } = await supabase
        .from('topic_articles')
        .select('id, shared_content_id, content_quality_score, topic_id, created_at, shared_article_content(title, body, url, published_at)')
        .eq('topic_id', topic_id)
        .eq('processing_status', 'new')
        // Own guard: Own arrivals are only ever approved by a person (flag off = every row, as before).
        .in('is_own', FEATURES.ownContent ? [false] : [false, true])
        .gte('content_quality_score', quality_threshold)
        .or(`held_at.is.null,held_at.lt.${heldRecheckBefore}`)
        .order('created_at', { ascending: false })
        .order('content_quality_score', { ascending: false })
        .limit(maxPerTopic);

      if (articlesError) {
        console.error(`❌ Error fetching articles for topic ${topic_id}:`, articlesError);
        continue;
      }

      if (!articles || articles.length === 0) {
        console.log(`  ✨ No qualifying articles for topic ${topic_id}`);
        continue;
      }

      console.log(`  📄 Found ${articles.length} qualifying articles`);

      let topicQueued = 0;

      const negativeKeywords = topicDefaultsMap[topic_id]?.negative_keywords || [];
      const familySafe = FEATURES.familySafe && topicDefaultsMap[topic_id]?.family_safe === true;
      const topicType = topicDefaultsMap[topic_id]?.topic_type;
      const newsValues = topicDefaultsMap[topic_id]?.newsValues;
      const localityGateActive = topicType === 'regional' && !!newsValues && !!topicDefaultsMap[topic_id]?.hasAnchors;
      let topicHeldForLocality = 0;
      let topicHeldForCategory = 0;
      let topicTooOld = 0;

      // Per-category feed settings (enabled / threshold / radius). Fails open.
      const categoryGate = await loadCategoryGate(supabase, topic_id);


      // Batched pre-checks for this page of articles (2 queries instead of 2/article)
      const batchArticleIds = (articles as any[]).map((a) => a.id as string);
      const [batchStoryLinked, batchActiveQueued, batchHandled] = await Promise.all([
        fetchStoryLinkedIds(batchArticleIds),
        fetchActiveQueueIds(batchArticleIds),
        fetchHandledIds(batchArticleIds),
      ]);

      for (const article of articles as any[]) {
        // Content comes from the JOIN above. Supabase returns the embedded row as
        // an object (or null). Normalise to a single record.
        const embedded = article.shared_article_content;
        let sharedContent: { title: string | null; body: string | null; url: string | null; published_at?: string | null } | null =
          Array.isArray(embedded) ? (embedded[0] ?? null) : (embedded ?? null);

        // Defensive fallback: if the JOIN somehow returned no content but we need
        // it for gating, fetch once. On failure we DO NOT hold (fail-open) below.
        if (!sharedContent && (familySafe || negativeKeywords.length > 0 || localityGateActive || categoryGate.active) && article.shared_content_id) {
          const { data } = await supabase
            .from('shared_article_content')
            .select('title, body, url, published_at')
            .eq('id', article.shared_content_id)
            .maybeSingle();
          sharedContent = data;
        }

        // Old news is the owner's call: Autopilot never writes an item past the age limit, however it
        // came back into the pool. It stays in the Story pool, untouched. An owner's own run is by hand.
        if (staleForAutopilot({ sourceDate: sharedContent?.published_at, arrival: article.created_at, at: Date.now(), byHand: !!ownerTopicId })) {
          topicTooOld++;
          continue;
        }

        // Family-safe (owner's choice): drop adult, violent and gambling stories early.
        if (familySafe && sharedContent) {
          const verdict = familySafeVerdict(sharedContent.title, sharedContent.body);
          if (!verdict.safe) {
            const reason = familySafeReason(verdict);
            console.log(`  🛡️ Discarding article ${article.id}: ${reason}`);
            await supabase.from('topic_articles').update({ processing_status: 'discarded' }).eq('id', article.id);
            const sourceUrl = sharedContent.url || article.shared_content_id;
            await supabase.from('discarded_articles').upsert({
              topic_id: topic_id,
              url: sourceUrl,
              normalized_url: String(sourceUrl).toLowerCase().trim(),
              title: sharedContent.title,
              discarded_reason: reason,
              discarded_by: 'family-safe',
            }, { onConflict: 'topic_id,normalized_url', ignoreDuplicates: true });
            continue;
          }
        }

        // Negative keyword check: reject matches
        if (negativeKeywords.length > 0 && sharedContent) {
          const fullText = `${(sharedContent.title || '').toLowerCase()} ${(sharedContent.body || '').toLowerCase()}`;
          const matchedKeyword = negativeKeywords.find((kw: string) => fullText.includes(kw.toLowerCase()));
          if (matchedKeyword) {
            console.log(`  🚫 Discarding article ${article.id}: negative keyword "${matchedKeyword}"`);
            await supabase
              .from('topic_articles')
              .update({ processing_status: 'discarded' })
              .eq('id', article.id);
            // Record in discarded_articles for suppression
            const sourceUrl = sharedContent.url || article.shared_content_id;
            await supabase.from('discarded_articles').upsert({
              topic_id: topic_id,
              url: sourceUrl,
              normalized_url: sourceUrl.toLowerCase().trim(),
              title: sharedContent.title,
              discarded_reason: `Negative keyword: ${matchedKeyword}`,
              discarded_by: 'auto-simplify-queue',
            }, { onConflict: 'topic_id,normalized_url', ignoreDuplicates: true });
            continue;
          }
        }

        // Per-category settings (guessed category + owner overrides).
        const categoryDecision = applyCategoryGate(
          categoryGate,
          sharedContent?.title || '',
          sharedContent?.body || '',
          typeof article.content_quality_score === 'number' ? article.content_quality_score : null
        );

        // Park a held article for 24h so it stops occupying the queue window.
        const markHeld = async (reason: string) => {
          await supabase
            .from('topic_articles')
            .update({ held_at: new Date().toISOString(), held_reason: reason.slice(0, 200) })
            .eq('id', article.id);
        };

        if (categoryDecision.hold) {
          console.log(`  🗂️ Category gate HELD article ${article.id} — ${categoryDecision.reason}`);
          topicHeldForCategory++;
          await markHeld(`category: ${categoryDecision.reason ?? 'held'}`);
          continue; // leave processing_status = 'new' for manual review
        }

        // News values (regional topics only): decide the place tier, apply the
        // owner's dial, and only auto-publish what clears their bar. Everything
        // else stays 'new' in Arrivals for manual review.
        if (localityGateActive && newsValues) {
          const title = sharedContent?.title || '';
          const body = sharedContent?.body || '';

          const place = detectPlaceTier(title, body, newsValues);
          const verdict = applyNewsValues(
            typeof article.content_quality_score === 'number' ? article.content_quality_score : 0,
            title,
            body,
            newsValues,
            place
          );

          await supabase
            .from('topic_articles')
            .update({ place_tier: verdict.tier })
            .eq('id', article.id);

          if (!verdict.autoPublish) {
            console.log(
              `  🧭 News values HELD article ${article.id} — ${verdict.reason} ` +
              `(score ${verdict.score}) title="${title.slice(0, 80)}"`
            );
            topicHeldForLocality++;
            await markHeld(verdict.reason);
            continue; // leave processing_status = 'new'
          }

          console.log(`  ✅ News values PASSED article ${article.id} — ${verdict.reason} (score ${verdict.score})`);
        }




        // Check for an ACTIVE queue item only (pending/processing).
        // A finished (completed/failed) row must NOT block re-evaluation —
        // otherwise "zombie" articles permanently clog the top-of-queue fetch.
        if (batchActiveQueued.has(article.id)) {
          console.log(`  ⏭️  Skipping article ${article.id}: active queue item in progress`);
          continue;
        }

        // Check if a story already exists for this topic_article
        if (batchStoryLinked.has(article.id)) {
          console.log(`  ⏭️  Skipping article ${article.id}: story already exists`);
          // Mark as processed so we don't re-evaluate
          await supabase
            .from('topic_articles')
            .update({ processing_status: 'processed' })
            .eq('id', article.id);
          continue;
        }

        // Already skipped once as a repeat: settle it instead of queueing it again. An owner's own run still can.
        if (!mayQueueAgain({ hasStory: false, activeJob: false, skippedBefore: batchHandled.has(article.id), byHand: !!ownerTopicId })) {
          console.log(`  ⏭️  Skipping article ${article.id}: already skipped as a repeat`);
          await supabase
            .from('topic_articles')
            .update({ processing_status: 'processed' })
            .eq('id', article.id);
          continue;
        }

        // No active queue item and no story. If a stale (completed/failed) queue
        // row exists for this article, remove it so we can re-queue cleanly.
        await supabase
          .from('content_generation_queue')
          .delete()
          .eq('topic_article_id', article.id);

        // Insert into queue with topic voice defaults
        const defaults = topicDefaultsMap[article.topic_id] || {};
        const { error: insertError } = await supabase
          .from('content_generation_queue')
          .insert({
            slidetype: 'feed',
            topic_article_id: article.id,
            shared_content_id: article.shared_content_id,
            status: 'pending',
            created_at: new Date().toISOString(),
            attempts: 0,
            max_attempts: 3,
            tone: defaults.tone || null,
            writing_style: defaults.writing_style || null,
            audience_expertise: defaults.audience_expertise || null,
          });

        if (insertError) {
          // 23505 = an active queue job already exists for this article; safe to skip
          if ((insertError as any).code !== '23505') {
            console.error(`  ❌ Error queueing article ${article.id}:`, insertError);
            continue;
          }
          console.log(`  ↩︎ Article ${article.id} already has an active queue job — skipping`);
        }

        // Mark topic_article as processed (and clear any previous hold)
        await supabase
          .from('topic_articles')
          .update({ processing_status: 'processed', held_at: null, held_reason: null })
          .eq('id', article.id);

        console.log(`  ✅ Queued article ${article.id} (score: ${article.content_quality_score}%)`);
        totalQueued++;
        topicQueued++;
      }

      if (topicQueued > 0) {
        topicsWithNewItems.push(topic_id);
      }

      if (topicHeldForLocality > 0) {
        console.log(`  🧭 Locality gate held ${topicHeldForLocality} article(s) for manual review in topic ${topic_id}`);
      }

      if (topicTooOld > 0) {
        console.log(`  🕰️ Left ${topicTooOld} article(s) over ${AUTOPILOT_MAX_AGE_HOURS}h old in the pool for the owner in topic ${topic_id}`);
      }

      if (topicHeldForCategory > 0) {
        console.log(`  🗂️ Category settings held ${topicHeldForCategory} article(s) for manual review in topic ${topic_id}`);
      }

    }

    // 3. If we queued anything, invoke queue-processor to generate stories immediately
    if (totalQueued > 0) {
      console.log(`\n🚀 Invoking queue-processor for ${totalQueued} queued items...`);
      try {
        const { error: qpError } = await supabase.functions.invoke('queue-processor', {
          body: {},
        });
        if (qpError) {
          console.error('❌ queue-processor invocation error:', qpError);
        } else {
          console.log('✅ queue-processor completed successfully');
        }
      } catch (err) {
        console.error('❌ queue-processor invocation exception:', err);
      }

      // 4. After processing, invoke auto-illustrate for each topic that had new items
      for (const topicId of (ownerTopicId ? [] : topicsWithNewItems)) {
        console.log(`🎨 Invoking auto-illustrate-stories for topic ${topicId}...`);
        try {
          const { error: aiError } = await supabase.functions.invoke('auto-illustrate-stories', {
            body: { topicId, maxIllustrations: 5 },
          });
          if (aiError) {
            console.error(`❌ auto-illustrate error for topic ${topicId}:`, aiError);
          } else {
            console.log(`✅ auto-illustrate completed for topic ${topicId}`);
          }
        } catch (err) {
          console.error(`❌ auto-illustrate exception for topic ${topicId}:`, err);
        }
      }
    }

    // 5. Log summary
    console.log(`\n📊 Auto-simplify queue summary: ${totalQueued} articles queued across ${topicsWithNewItems.length} topics`);

    await supabase.from('system_logs').insert({
      event_type: 'auto_simplify_queue',
      severity: 'info',
      message: `Auto-simplify queue check completed`,
      metadata: {
        timestamp: startTime,
        topics_checked: topicSettings.length,
        topics_with_new_items: topicsWithNewItems.length,
        total_queued: totalQueued,
        invoked_queue_processor: totalQueued > 0,
        invoked_auto_illustrate: !ownerTopicId && topicsWithNewItems.length > 0,
        owner_run_topic: ownerTopicId,
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        topics_checked: topicSettings.length,
        topics_with_new_items: topicsWithNewItems.length,
        queued: totalQueued,
        invoked_queue_processor: totalQueued > 0,
        invoked_auto_illustrate: ownerTopicId ? [] : topicsWithNewItems,
        timestamp: startTime,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('❌ Auto-simplify queue error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
