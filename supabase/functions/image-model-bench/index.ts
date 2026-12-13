import { isPublicHttpUrl, fetchPublic } from '../_shared/safeUrl.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.55.0';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.23.8';
import {
  analyzeStoryTone,
  extractLocationDetails,
  matchPlaceName,
  extractSubjectMatter,
  buildIllustrativePrompt,
  buildPhotographicPrompt,
  generateSatiricalGag,
  buildSatiricalPrompt,
} from '../_shared/prompt-helpers.ts';

// Image model comparison bench.
// Generates the SAME production prompt for a story across several models and
// quality levels so the replacement for GPT Image 1.5 (removed from the API on
// 1 December 2026) can be chosen on evidence. Writes only to
// image_bench_results and the visuals bucket under bench/ — never to stories.

// Per-image prices at 1536x1024. Used as an estimate; the real figure is
// recalculated from reported usage where the API returns it.
const PRICES: Record<string, Record<string, number>> = {
  'gpt-image-1.5': { low: 0.013, medium: 0.05, high: 0.2 },
  'gpt-image-2': { low: 0.006, medium: 0.041, high: 0.165 },
  'gpt-image-2.5-flare': { low: 0.006, medium: 0.041, high: 0.165, xhigh: 0.25, max: 0.32 },
  'gpt-image-2.5-sunburst': { low: 0.006, medium: 0.041, high: 0.165, xhigh: 0.25, max: 0.32 },
};

// Edge functions are killed after 150s idle, and a single high-quality image can
// take over a minute. One image per invocation; the admin page loops the grid.
const MAX_GENERATIONS_PER_RUN = 1;

const requestSchema = z.object({
  storyIds: z.array(z.string().uuid()).min(1).max(4),
  models: z.array(z.enum([
    'gpt-image-1.5',
    'gpt-image-2',
    'gpt-image-2.5-flare',
    'gpt-image-2.5-sunburst',
  ])).min(1).max(4),
  qualities: z.array(z.enum(['low', 'medium', 'high', 'xhigh', 'max'])).min(1).max(5),
  promptOverride: z.string().max(6000).optional(),
  runId: z.string().uuid().optional(),
  // Existing pictures (usually Image 1.5 premium covers) handed to the newer
  // models as a house-style reference.
  referenceImageUrls: z.array(z.string().url()).max(3).optional(),
  promptVariant: z.enum(['current', 'handmade', 'satirical']).optional(),
});

// Appended to the prompt when reference pictures are supplied, so the model
// treats them as style guidance rather than content to reproduce.
const STYLE_REFERENCE_NOTE =
  '\n\nSTYLE REFERENCE: The attached image(s) are examples of the required house style only. ' +
  'Match their artistic treatment, palette handling, level of abstraction, lighting, composition ' +
  'balance and finish as closely as possible. Do NOT copy their subject matter, characters, ' +
  'text or scene — illustrate the new subject described above in that same style. ' +
  'Match the AMOUNT of detail as strictly as the look: the same small number of distinct flat ' +
  'shapes, the same flatness, the same ink count, the same level of abstraction in faces and ' +
  'backgrounds. If unsure, draw LESS than the reference — under-detailing is preferred to ' +
  'over-detailing.';

// Appended when photographs of the real place are attached after the style
// references, so architecture comes from the photos and finish from the style.
const SUBJECT_REFERENCE_NOTE =
  '\n\nSUBJECT REFERENCE: The final attached image(s) are PHOTOGRAPHS of the real place named above. ' +
  'They define the ARCHITECTURE ONLY: overall massing, proportions, number of storeys, roofline, ' +
  'window pattern, materials and setting. Reproduce those shapes faithfully so the place is ' +
  'recognisable. Do NOT copy the photographs literally, and do NOT take their photographic look, ' +
  'colour, lighting or level of detail — the finish must come entirely from the house style ' +
  'reference(s), reduced to the same small number of flat shapes.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authorization header required' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseAuth = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false }, global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabaseAuth.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { data: isSuperAdmin } = await supabase.rpc('has_role', {
      _user_id: user.id,
      _role: 'superadmin',
    });
    if (isSuperAdmin !== true) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: 'Invalid request', details: parsed.error.flatten().fieldErrors }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { storyIds, models, qualities, promptOverride } = parsed.data;
    const promptVariant = parsed.data.promptVariant ?? 'current';
    const runId = parsed.data.runId ?? crypto.randomUUID();
    const referenceImageUrls = parsed.data.referenceImageUrls ?? [];

    // Download the reference pictures once per run.
    const referenceBlobs: { blob: Blob; name: string }[] = [];
    for (const url of referenceImageUrls) {
      try {
        if (!(await isPublicHttpUrl(url))) throw new Error('Reference address not allowed');
        const refRes = await fetchPublic(url);
        if (!refRes.ok) throw new Error(`${refRes.status}`);
        const buf = new Uint8Array(await refRes.arrayBuffer());
        const type = refRes.headers.get('content-type') || 'image/png';
        const ext = type.includes('webp') ? 'webp' : type.includes('jpeg') ? 'jpg' : 'png';
        referenceBlobs.push({
          blob: new Blob([buf], { type }),
          name: `reference-${referenceBlobs.length + 1}.${ext}`,
        });
      } catch (error) {
        console.warn(`Could not load reference image ${url}: ${error}`);
      }
    }

    const planned = storyIds.length * models.length * qualities.length;
    if (planned > MAX_GENERATIONS_PER_RUN) {
      return new Response(
        JSON.stringify({
          error: `That grid would generate ${planned} images. The limit per run is ${MAX_GENERATIONS_PER_RUN} — reduce the stories, models or quality levels.`,
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
    if (!OPENAI_API_KEY) {
      return new Response(JSON.stringify({ error: 'OPENAI_API_KEY not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const results: unknown[] = [];

    for (const storyId of storyIds) {
      // ---- Build the exact production prompt for this story ----
      const { data: story } = await supabase
        .from('stories')
        .select('id, title, article:article_id(topic_id), topic_article:topic_article_id(topic_id)')
        .eq('id', storyId)
        .single();

      if (!story) {
        results.push({ storyId, error: 'Story not found' });
        continue;
      }

      const topicId = (story as any).article?.topic_id || (story as any).topic_article?.topic_id || null;

      let illustrationStyle = 'editorial_illustrative';
      let primaryColor = '#10B981';
      let topicRegion: string | undefined;
      let topicLandmarks: string[] | undefined;
      let topicLandmarkDescriptions: Record<string, string> | null = null;
      let topicLandmarkPhotos: Record<string, Array<{ url: string }>> | null = null;

      if (topicId) {
        const { data: topicData } = await supabase
          .from('topics')
          .select('illustration_style, illustration_primary_color, region, landmarks, landmark_descriptions, landmark_reference_images')
          .eq('id', topicId)
          .single();
        if (topicData?.illustration_style) illustrationStyle = topicData.illustration_style;
        if (topicData?.illustration_primary_color) primaryColor = topicData.illustration_primary_color;
        if (topicData?.region) topicRegion = topicData.region;
        if (Array.isArray(topicData?.landmarks)) topicLandmarks = topicData.landmarks as string[];
        const rawDescriptions = (topicData as any)?.landmark_descriptions;
        if (rawDescriptions && typeof rawDescriptions === 'object' && !Array.isArray(rawDescriptions)) {
          topicLandmarkDescriptions = rawDescriptions as Record<string, string>;
        }
        const rawPhotos = (topicData as any)?.landmark_reference_images;
        if (rawPhotos && typeof rawPhotos === 'object' && !Array.isArray(rawPhotos)) {
          topicLandmarkPhotos = rawPhotos as Record<string, Array<{ url: string }>>;
        }
      }

      const { data: slides } = await supabase
        .from('slides')
        .select('content, slide_number')
        .eq('story_id', storyId)
        .order('slide_number', { ascending: true });

      let prompt = promptOverride;
      const subjectPhotoUrls: string[] = [];
      if (!prompt && promptVariant === 'satirical') {
        // Two-stage: a text model writes the joke, then we wrap it in the
        // broadsheet cartoon style brief. No landmark photos — the gag is
        // symbolic, not architectural.
        const gag = await generateSatiricalGag(slides || [], OPENAI_API_KEY, (story as any).title);
        if (!gag) {
          results.push({ storyId, error: 'Story not suitable for satire (or gag generation failed)' });
          continue;
        }
        prompt = buildSatiricalPrompt(gag, (story as any).title);
      } else if (!prompt) {
        const [storyTone, locationDetails] = await Promise.all([
          analyzeStoryTone(slides || [], OPENAI_API_KEY),
          extractLocationDetails(slides || [], OPENAI_API_KEY, topicLandmarks, topicRegion, topicLandmarkDescriptions),
        ]);
        const subjectMatter = await extractSubjectMatter(
          slides || [],
          OPENAI_API_KEY,
          (story as any).title,
          locationDetails
        );
        prompt = illustrationStyle === 'editorial_photographic'
          ? buildPhotographicPrompt(storyTone, subjectMatter, (story as any).title, primaryColor, topicRegion, locationDetails)
          : buildIllustrativePrompt(storyTone, subjectMatter, (story as any).title, primaryColor, topicRegion, locationDetails, promptVariant as 'current' | 'handmade');

        if (locationDetails && topicLandmarkPhotos) {
          const placeName = locationDetails.split('(')[0].trim() || locationDetails;
          const candidates = Object.keys(topicLandmarkPhotos).filter(
            (p) => Array.isArray(topicLandmarkPhotos![p]) && topicLandmarkPhotos![p].length > 0
          );
          const bestPlace = matchPlaceName(placeName, candidates);
          if (bestPlace) {
            for (const photo of topicLandmarkPhotos[bestPlace]) {
              const url = (photo as any)?.url;
              if (typeof url === 'string' && url) subjectPhotoUrls.push(url);
            }
          }
        }
      }

      // Photographs of the real place, loaded fail-open.
      const subjectBlobs: { blob: Blob; name: string }[] = [];
      for (const url of subjectPhotoUrls.slice(0, 2)) {
        try {
          const res = await fetchPublic(url);
          if (!res.ok) throw new Error(`${res.status}`);
          const bytes = new Uint8Array(await res.arrayBuffer());
          const type = res.headers.get('content-type') || 'image/png';
          const ext = type.includes('webp') ? 'webp' : type.includes('jpeg') ? 'jpg' : 'png';
          subjectBlobs.push({
            blob: new Blob([bytes], { type }),
            name: `subject-${subjectBlobs.length + 1}.${ext}`,
          });
        } catch (error) {
          console.warn(`Could not load place photo ${url}: ${error}`);
        }
      }

      // ---- Generate across the grid ----
      for (const model of models) {
        for (const quality of qualities) {
          const isTwoFive = model.startsWith('gpt-image-2.5');
          if (!isTwoFive && (quality === 'xhigh' || quality === 'max')) continue;

          const started = Date.now();
          // Reference pictures only work through the image-edits route, and
          // only on the newer models. Image 1.5 stays on plain generation so it
          // remains the honest baseline being matched.
          const useReferences = referenceBlobs.length > 0 && model !== 'gpt-image-1.5';
          const usePlacePhotos = useReferences && subjectBlobs.length > 0;
          try {
            let res: Response;
            if (useReferences) {
              const form = new FormData();
              form.append('model', model);
              form.append(
                'prompt',
                `${prompt}${STYLE_REFERENCE_NOTE}${usePlacePhotos ? SUBJECT_REFERENCE_NOTE : ''}`,
              );
              form.append('n', '1');
              form.append('size', '1536x1024');
              form.append('quality', quality);
              form.append('output_format', 'webp');
              form.append('output_compression', '80');
              for (const ref of [...referenceBlobs.slice(0, 2), ...(usePlacePhotos ? subjectBlobs : [])]) {
                form.append('image[]', ref.blob, ref.name);
              }
              res = await fetch('https://api.openai.com/v1/images/edits', {
                method: 'POST',
                headers: { Authorization: `Bearer ${OPENAI_API_KEY}` },
                body: form,
              });
            } else {
              res = await fetch('https://api.openai.com/v1/images/generations', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${OPENAI_API_KEY}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  model,
                  prompt,
                  n: 1,
                  size: '1536x1024',
                  quality,
                  output_format: 'webp',
                  output_compression: 80,
                }),
              });
            }

            if (!res.ok) {
              const text = await res.text();
              throw new Error(`${res.status}: ${text.slice(0, 300)}`);
            }

            const json = await res.json();
            const b64 = json?.data?.[0]?.b64_json;
            if (!b64) throw new Error('No image returned');

            const binary = atob(b64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

            const fileName = `bench/${runId}/${storyId}-${model}-${quality}.webp`;
            const { error: uploadError } = await supabase.storage
              .from('visuals')
              .upload(fileName, bytes, { contentType: 'image/webp', upsert: true });
            if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

            const imageUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/visuals/${fileName}`;

            // Prefer the reported token usage; fall back to the per-tier estimate.
            const outputTokens = json?.usage?.output_tokens ?? null;
            const costUsd = outputTokens
              ? Number(((outputTokens / 1_000_000) * 30).toFixed(4))
              : PRICES[model]?.[quality] ?? null;

            const durationMs = Date.now() - started;

            await supabase.from('image_bench_results').insert({
              run_id: runId,
              story_id: storyId,
              topic_id: topicId,
              story_title: (story as any).title,
              model,
              quality,
              prompt,
              image_url: imageUrl,
              cost_usd: costUsd,
              duration_ms: durationMs,
              success: true,
              reference_image_urls: useReferences ? referenceImageUrls : null,
              prompt_variant: promptVariant,
            });

            results.push({ storyId, model, quality, imageUrl, costUsd, durationMs, prompt, promptVariant });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.warn(`Bench failure ${model}/${quality} on ${storyId}: ${message}`);

            await supabase.from('image_bench_results').insert({
              run_id: runId,
              story_id: storyId,
              topic_id: topicId,
              story_title: (story as any).title,
              model,
              quality,
              prompt,
              success: false,
              error: message,
              duration_ms: Date.now() - started,
              reference_image_urls: useReferences ? referenceImageUrls : null,
              prompt_variant: promptVariant,
            });

            results.push({ storyId, model, quality, error: message, prompt, promptVariant });
          }

        }
      }
    }

    return new Response(
      JSON.stringify({ success: true, runId, generated: results.length, results }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('image-model-bench error:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
