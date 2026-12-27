import { encodeShareJpeg } from '../_shared/jpegEncode.ts';
import { shareFields } from '../_shared/sharePicture.ts';
import { pictureBrief, sceneDirection, compositionRule } from '../_shared/pictureVariety.ts'
import { userOwnsTopic } from '../_shared/auth.ts'
import { pickIllustrationColours } from '../_shared/illustration-color.ts'
import { colourSetRule, type ColourSet } from '../_shared/illustrationColourSets.ts'
import { topicOwner, isBillingEnforced, meterUsage, agencyFeedState, AGENCY_PAUSE_MESSAGES } from '../_shared/allowance.ts'
/** gpt-image-2 per-1M-token rates (text in $5, image in $8, image out $30). */
function imageTokenCostUsd(textIn: number, imageIn: number, out: number) {
  return (textIn * 5 + imageIn * 8 + out * 30) / 1_000_000
}
import { handleGroupArt } from './groupArt.ts'
import { handleStyleReferenceUpload } from './styleReference.ts'
import { pictureCredits, tierForModel, prepCostUsd, PREP_MODEL, referenceWidth, smallerReferencesFor } from '../_shared/rateCard.ts'
import { styleCardFor, cardReferenceUrls, cardPromptLines, cleanCard } from '../_shared/styleCard.ts'
import { recordAiCall } from '../_shared/aiSpend.ts'
import type { PrepMeter } from '../_shared/prompt-helpers.ts'
import { automaticPictureBlock } from '../_shared/illustration-gate.ts'
import { serve } from "https://deno.land/std@0.192.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts'
import { 
  analyzeStoryTone, 
  extractSubjectMatter,
  extractLocationDetails,
  matchPlaceName,
  buildIllustrativePrompt, illustrativeVariantForQuality, deepInkFor, foilInkFor, NO_FRAME_RULE, WHITE_PAPER_RULE,
  buildPhotographicPrompt, customStyleBrief,
  generateSatiricalGag,
  buildSatiricalPrompt,
} from '../_shared/prompt-helpers.ts'
import { checkAnonymity } from '../_shared/anonymity-guard.ts'
import {
  loadStyleReferences,
  loadReferenceImagesFromUrls,
  HOUSE_STYLE_REFERENCE_URLS,
  type StyleReferenceBlob,
  STYLE_REFERENCE_NOTE,
  SUBJECT_REFERENCE_NOTE,
} from '../_shared/style-references.ts'

/**
 * Generate context-aware animation suggestions using GPT-4o-mini
 * Cost: ~$0.00005 per call (negligible)
 */
async function generateAnimationSuggestions(
  subjectMatter: string,
  storyTitle: string,
  openaiKey: string,
  meter?: PrepMeter
): Promise<string[]> {
  if (!openaiKey) {
    console.warn('No OpenAI API key - skipping animation suggestions');
    return [];
  }

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-5.4-mini',
        reasoning_effort: 'none',
        messages: [{
          role: 'user',
          content: `Given this editorial illustration subject, suggest exactly 4 subtle animation movements for a 5-second cinemagraph.

SUBJECT: ${subjectMatter}
HEADLINE: ${storyTitle}

RULES:
- Each suggestion: 3-5 words maximum
- Focus on MOTION only (what moves, how)
- Subtle, natural movements
- One for main subject, one for environment

Return ONLY a JSON array of 4 strings.`
        }],
        max_completion_tokens: 80,
      }),
    });

    if (!response.ok) {
      console.warn('Animation suggestions API error, skipping:', response.status);
      return [];
    }

    const data = await response.json();
    meter?.(data?.usage);
    let content = data.choices?.[0]?.message?.content || '[]';
    
    // Strip markdown code fences if present (e.g., ```json\n...\n```)
    content = content.trim();
    if (content.startsWith('```')) {
      content = content.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    }
    
    // Parse and validate the JSON array
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed) && parsed.every(item => typeof item === 'string')) {
      console.log('Generated animation suggestions:', parsed);
      return parsed.slice(0, 4); // Ensure max 4 suggestions
    }
    
    console.warn('Invalid animation suggestions format, skipping');
    return [];
  } catch (error) {
    console.warn('Animation suggestions failed (non-critical):', error);
    return []; // Graceful fallback
  }
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Valid illustration styles (matches DB enum)
const VALID_ILLUSTRATION_STYLES = ['editorial_illustrative', 'editorial_photographic', 'cartoon', 'bw_editorial_photo', 'anime', 'illustrated_icon', 'satirical'] as const
type IllustrationStyle = typeof VALID_ILLUSTRATION_STYLES[number]

// Every picture price comes from the shared rate card (_shared/rateCard.ts).
// Applies to every feed and every model: no franchise characters, mascots or logos.
const TRADEMARK_RULE = 'Never depict trademarked, copyrighted or franchise characters, creatures, mascots, logos, brand marks or product packaging; use only original, generic shapes.'

function isValidIllustrationStyle(value: unknown): value is IllustrationStyle {
  return typeof value === 'string' && 
    VALID_ILLUSTRATION_STYLES.includes(value as IllustrationStyle)
}

// Zod schema for request validation
const requestSchema = z.object({
  storyId: z.string().uuid(),
  model: z.string().max(100).optional().default('gpt-image-2-low'),
  isAutomated: z.boolean().optional().default(false), // Lifecycle tracking flag
  useBatch: z.boolean().optional().default(false), // Discounted overnight route (backlog only)
  // A style card being tried out in Settings: draws a preview from this story, never changes the story.
  previewCard: z.unknown().optional(),
});

// Soft cap on how many times one story's image may be regenerated.
// Repeat regenerations were ~40% of image spend; superadmins bypass this.
const MAX_ILLUSTRATION_REGENERATIONS = 3;

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  let reservedUserId: string | null = null
  let measuredImageCostUsd: number | null = null
  let measuredTokens = 0
  let reservationKey: string | null = null
  let reservationSettled = false
  let claimId: string | null = null
  let claimStoryId: string | null = null
  let keepClaim = false
  let recordPrep: () => Promise<void> = async () => {}
  let prepTopicId: string | null = null
  let prepPayerId: string | null = null
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      console.error('Missing Authorization header');
      return new Response(
        JSON.stringify({ error: 'Authorization header required' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Parse and validate request body
    const body = await req.json();
    if (['generate', 'upload', 'library', 'reuse'].includes(body?.groupArt)) return await handleGroupArt(req, body, corsHeaders);
    if (body?.styleReference === 'upload' || body?.styleReference === 'stories') return await handleStyleReferenceUpload(req, body, corsHeaders);
    const validated = requestSchema.safeParse(body);
    
    if (!validated.success) {
      console.error('Validation error:', validated.error.errors);
      return new Response(
        JSON.stringify({ 
          error: 'Invalid request parameters',
          details: validated.error.errors.map(e => ({ path: e.path.join('.'), message: e.message }))
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { storyId } = validated.data;
    const previewCard = cleanCard(validated.data.previewCard);
    const isPreview = previewCard !== null;
    if (validated.data.previewCard != null && !isPreview) {
      return new Response(JSON.stringify({ error: 'Invalid request parameters' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    // A preview is always the owner's own act, drawn straight away.
    const isAutomated = isPreview ? false : validated.data.isAutomated;
    let useBatch = isPreview ? false : validated.data.useBatch;
    let model = validated.data.model;
    // Two tiers: the old middle tier now draws as Standard.
    if (model === 'gpt-image-2-medium') model = 'gpt-image-2-low';
    // What the prep calls (tone, place, scene, joke, motion ideas) used, recorded once per picture.
    const prep = { input: 0, output: 0, calls: 0 };
    const prepMeter: PrepMeter = (u) => { prep.input += u?.prompt_tokens ?? 0; prep.output += u?.completion_tokens ?? 0; prep.calls++; };
    recordPrep = async () => {
      if (prep.calls === 0) return
      const used = { ...prep }
      prep.input = 0; prep.output = 0; prep.calls = 0
      await recordAiCall({
        job: 'picture_prep', provider: 'openai', model: PREP_MODEL, outcome: 'ok',
        inputTokens: used.input, outputTokens: used.output, costUsd: prepCostUsd(used.input, used.output),
        topicId: prepTopicId, userId: prepPayerId,
      })
    }
    
    // Debug logging for lifecycle tracking
    console.log(`📊 Story Illustrator invoked - storyId: ${storyId}, model: ${model}, isAutomated: ${isAutomated}`);

    // User-authenticated client for auth checks
    const supabaseAuth = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
        global: {
          headers: { Authorization: authHeader },
        },
      }
    )
    
    // Service role client for database operations (bypasses RLS for performance)
    // The RLS policies on stories table have complex EXISTS subqueries that cause
    // statement timeouts when evaluated per-row. Using service role is safe here
    // because we verify user auth above and this is a system-level operation.
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    )
    
    // Model configuration mapping
    interface ModelConfig {
      provider: 'openai' | 'replicate-flux' | 'replicate-flux-pro' | 'midjourney';
      quality?: 'high' | 'medium' | 'low';
      speed?: 'fast' | 'relaxed';
      credits: number;
      cost: number;
      stylePrefix: string;
    }
    
    const modelConfigs: Record<string, ModelConfig> = {
      // OpenAI GPT Image 1.5 (official per-image pricing for 1536x1024)
      // https://platform.openai.com/docs/models/gpt-image-1.5
      'gpt-image-1.5-high': {
        provider: 'openai',
        quality: 'high',
        credits: 8,
        cost: 0.20,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-1.5-medium': {
        provider: 'openai',
        quality: 'medium',
        credits: 4,
        cost: 0.05,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-1.5-low': {
        provider: 'openai',
        quality: 'low',
        credits: 2,
        cost: 0.013,
        stylePrefix: 'cinematic and editorial style, '
      },

      // OpenAI GPT Image 2 — successor to Image 1.5, which OpenAI removes from
      // the API on 1 December 2026. Cheaper at every tier, same 1536x1024.
      'gpt-image-2-high': {
        provider: 'openai',
        quality: 'high',
        credits: 17,
        cost: 0.165,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-2-medium': {
        provider: 'openai',
        quality: 'medium',
        credits: 4,
        cost: 0.041,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-2-low': {
        provider: 'openai',
        quality: 'low',
        credits: 1,
        cost: 0.006,
        stylePrefix: 'cinematic and editorial style, '
      },

      // GPT Image 2.5 variants (latency-first Flare, quality-first Sunburst)
      'gpt-image-2.5-flare-high': {
        provider: 'openai',
        quality: 'high',
        credits: 7,
        cost: 0.165,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-2.5-flare-medium': {
        provider: 'openai',
        quality: 'medium',
        credits: 3,
        cost: 0.041,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-2.5-flare-low': {
        provider: 'openai',
        quality: 'low',
        credits: 1,
        cost: 0.006,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-2.5-sunburst-high': {
        provider: 'openai',
        quality: 'high',
        credits: 7,
        cost: 0.165,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-2.5-sunburst-medium': {
        provider: 'openai',
        quality: 'medium',
        credits: 3,
        cost: 0.041,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-2.5-sunburst-low': {
        provider: 'openai',
        quality: 'low',
        credits: 1,
        cost: 0.006,
        stylePrefix: 'cinematic and editorial style, '
      },
      'flux-1.1-pro': {
        provider: 'replicate-flux-pro',
        credits: 10,
        cost: 0.04,
        stylePrefix: 'photorealistic editorial photography, '
      },

      // MidJourney via KIE API (experimental)
      'midjourney-fast': {
        provider: 'midjourney',
        speed: 'fast',
        credits: 6,
        cost: 0.04,
        stylePrefix: 'cinematic editorial photography, '
      },
      'midjourney-relaxed': {
        provider: 'midjourney',
        speed: 'relaxed',
        credits: 4,
        cost: 0.02,
        stylePrefix: 'cinematic editorial photography, '
      },

      // Legacy support for older UI/model keys that map to GPT Image 1
      // (official per-image pricing for 1536x1024)
      // https://platform.openai.com/docs/models/gpt-image-1
      'gpt-image-1-high': {
        provider: 'openai',
        quality: 'high',
        credits: 8,
        cost: 0.25,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-1-medium': {
        provider: 'openai',
        quality: 'medium',
        credits: 4,
        cost: 0.063,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-1-low': {
        provider: 'openai',
        quality: 'low',
        credits: 2,
        cost: 0.016,
        stylePrefix: 'cinematic and editorial style, '
      },
      'gpt-image-1': {
        provider: 'openai',
        quality: 'medium',
        credits: 4,
        cost: 0.063,
        stylePrefix: 'cinematic and editorial style, '
      },
      'flux-dev': {
        provider: 'replicate-flux',
        credits: 3,
        cost: 0.025,
        stylePrefix: 'cinematic and editorial style, '
      }
    }
    
    let modelConfig = modelConfigs[model] || modelConfigs['gpt-image-2-low']

    if (!storyId) {
      return new Response(
        JSON.stringify({ error: 'Story ID is required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Check if this is an internal service-role call (from enhanced-content-generator, cron, etc.)
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const token = authHeader.replace('Bearer ', '');
    const isServiceRole = token === serviceRoleKey;

    let userId: string;

    if (isServiceRole) {
      // Internal call — skip user auth, use a system identifier
      console.log('Service role auth detected — internal call');
      userId = 'service-role';
    } else {
      // User call — validate JWT
      const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()
      if (authError) {
        console.error('Auth error:', authError.message);
        return new Response(
          JSON.stringify({ error: 'Unauthorized', details: authError.message }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (!user) {
        console.error('No user found from token');
        return new Response(
          JSON.stringify({ error: 'Unauthorized', details: 'Invalid or expired token' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      userId = user.id;
      console.log(`Authenticated user: ${userId}`);
    }

    // Check feature flag for photographic mode
    const { data: featureFlag } = await supabase
      .from('feature_flags')
      .select('enabled')
      .eq('flag_name', 'illustration_photographic_mode')
      .single()
    
    const photographicModeEnabled = featureFlag?.enabled ?? true

    // Get story details with topic information for illustration_style
    const { data: story, error: storyError } = await supabase
      .from('stories')
      .select(`
        *,
        article:article_id(topic_id),
        topic_article:topic_article_id(topic_id),
        slides(content)
      `)
      .eq('id', storyId)
      .single()

    if (storyError || !story) {
      return new Response(
        JSON.stringify({ error: 'Story not found' }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Determine topic_id from either architecture
    const topicId = (story as any).article?.topic_id || (story as any).topic_article?.topic_id

    // Signed-in callers may only draw pictures for stories on a feed they manage (owner or admin).
    if (!isServiceRole) {
      // can_manage_topic is revoked from browser roles, so check with the service client.
      if (!topicId || !userId || !(await userOwnsTopic(supabase, userId, topicId))) {
        return new Response(
          JSON.stringify({ error: 'Forbidden', details: 'Not your feed' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Editorial anonymity guard (defense-in-depth): in automated modes, never
    // attach an AI-generated image to a story about a sexual offence, since
    // victims have lifelong anonymity and an invented figure could be read as
    // the victim. Manual illustration is still allowed for editorial judgement.
    if (isAutomated) {
      // Owner's "no picture" choices win over every automatic picture (publish, autopilot).
      let autoSettings: { automation_mode?: string | null; auto_illustrate_in_holiday?: boolean | null } | null = null
      if (topicId) {
        const { data } = await supabase
          .from('topic_automation_settings')
          .select('automation_mode, auto_illustrate_in_holiday')
          .eq('topic_id', topicId)
          .maybeSingle()
        autoSettings = data
      }
      // Waiting stories (draft, ready, queued) get no automatic picture until they are live.
      const reason = automaticPictureBlock(story as any, autoSettings)
      if (reason) {
        console.log(`Skipping automated illustration for story ${storyId}: ${reason}`)
        const message = reason === 'not_live'
          ? 'Automatic picture skipped: the story is not published yet.'
          : 'Automatic picture skipped: the owner turned pictures off.'
        return new Response(
          JSON.stringify({ success: true, skipped: true, reason, message }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const check = checkAnonymity(
        (story as any).title,
        ...(((story as any).slides || []).map((s: any) => s.content)),
      )
      if (check.requiresAnonymity) {
        console.log(`Anonymity guard: skipping automated illustration for story ${storyId} (matched "${check.matched}")`)
        return new Response(
          JSON.stringify({
            success: true,
            skipped: true,
            reason: 'anonymity_protected',
            message: 'Automated illustration skipped: sexual-offence stories require victim anonymity.',
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }
    
    // Fetch topic's illustration_style, primary color, and landmarks
    let illustrationStyle: IllustrationStyle = 'editorial_illustrative' // default
    let primaryColor: string = '#10B981' // default mint green
    let colourSet: ColourSet | null = null
    let topicRegion: string | undefined = undefined // for place-accurate prompts
    let topicLandmarks: string[] | undefined = undefined // for landmark-accurate rendering
    let topicLandmarkDescriptions: Record<string, string> | null = null // owner-written appearance notes
    let topicLandmarkPhotos: Record<string, Array<{ url: string }>> | null = null // owner-saved reference photos
    
    // Brand, character or fandom feeds: never draw trademarked characters or logos.
    let brandSafePictures = false
    let styleCard = styleCardFor({})

    if (topicId) {
      const { data: topicData } = await supabase
        .from('topics')
        .select('illustration_style, picture_style_card, illustration_primary_color, region, landmarks, landmark_descriptions, landmark_reference_images, brand_safe_pictures')
        .eq('id', topicId)
        .single()
      
      brandSafePictures = (topicData as any)?.brand_safe_pictures === true

      // The feed's style card decides the look; a feed with no saved card gets one from its old style.
      styleCard = styleCardFor({
        illustration_style: topicData?.illustration_style,
        picture_style_card: isPreview ? previewCard : (topicData as any)?.picture_style_card,
      })
      if (isValidIllustrationStyle(styleCard.style)) {
        illustrationStyle = styleCard.style
      } else {
        console.warn(`Invalid picture style: ${styleCard.style}, using default`)
      }
      
      // Use topic's primary color if set
      if (topicData?.illustration_primary_color) {
        primaryColor = topicData.illustration_primary_color
        console.log(`Using topic primary color: ${primaryColor}`)
      }
      const picked = await pickIllustrationColours(supabase, topicId, primaryColor)
      primaryColor = picked.color
      colourSet = picked.set
      if (colourSet) console.log(`Colour set: ${colourSet.id}`)
      console.log(`Illustration colour for this story: ${primaryColor}`)
      
      // Capture region for place-accurate image prompts
      if (topicData?.region) {
        topicRegion = topicData.region
        console.log(`Using topic region for place accuracy: ${topicRegion}`)
      }
      
      // Capture landmarks for location-accurate rendering
      if (topicData?.landmarks && Array.isArray(topicData.landmarks)) {
        topicLandmarks = topicData.landmarks
        console.log(`Using topic landmarks for location accuracy: ${topicLandmarks.length} landmarks available`)
      }

      // Owner-written descriptions of how each place actually looks (fail-open)
      const rawDescriptions = (topicData as any)?.landmark_descriptions
      if (rawDescriptions && typeof rawDescriptions === 'object' && !Array.isArray(rawDescriptions)) {
        topicLandmarkDescriptions = rawDescriptions as Record<string, string>
        console.log(`Landmark descriptions available: ${Object.keys(topicLandmarkDescriptions).length}`)
      }

      // Owner-saved reference photographs of each place (fail-open)
      const rawPhotos = (topicData as any)?.landmark_reference_images
      if (rawPhotos && typeof rawPhotos === 'object' && !Array.isArray(rawPhotos)) {
        topicLandmarkPhotos = rawPhotos as Record<string, Array<{ url: string }>>
      }
    }

    if (brandSafePictures && isAutomated) {
      console.log(`Brand-safe feed: skipping automated illustration for story ${storyId}; the source picture stays`)
      return new Response(
        JSON.stringify({
          success: true,
          skipped: true,
          reason: 'brand_safe_pictures',
          message: 'This feed keeps each source\'s own picture instead of drawing characters or logos.',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    if (brandSafePictures && ['satirical', 'cartoon', 'anime'].includes(illustrationStyle)) {
      // Character-led styles invite copied characters; use a plain graphic style instead.
      illustrationStyle = 'illustrated_icon'
    }
    // Satire always renders on Sunburst medium, whichever tier was picked
    let satiricalGag: Record<string, string | null> | null = null
    let satiricalDeclined = false
    if (illustrationStyle === 'satirical') {
      model = 'gpt-image-2.5-sunburst-medium'
      modelConfig = { ...modelConfigs['gpt-image-2.5-sunburst-medium'], credits: pictureCredits({ tier: 'standard', references: false, satirical: true }) }
    }



    // Guard: Photographic style requires feature flag and Replicate API key
    if (illustrationStyle === 'editorial_photographic') {
      if (!photographicModeEnabled) {
        return new Response(
          JSON.stringify({ 
            error: 'Photographic illustration mode is currently disabled. Please use illustrative style or try again later.' 
          }),
          { 
            status: 503, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
      
      if (model === 'flux-1.1-pro' && !Deno.env.get('REPLICATE_API_TOKEN')) {
        return new Response(
          JSON.stringify({ 
            error: 'FLUX photographic generation is not available. Replicate API is not configured.' 
          }),
          { 
            status: 503, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    console.log(`Generating illustration for story ${storyId} with style: ${illustrationStyle}, model: ${model}`)

    // Fetch all slides for the story to analyze full narrative
    const { data: slides, error: slidesError } = await supabase
      .from('slides')
      .select('content, slide_number')
      .eq('story_id', storyId)
      .order('slide_number', { ascending: true })

    if (slidesError) {
      console.error('Error fetching slides:', slidesError)
    }

    // Weight early slides more heavily for illustration - first 3 slides are primary narrative
    const slideContent = slides?.map((s, idx) => {
      const weight = idx < 3 ? '' : '(background context: ';
      const suffix = idx < 3 ? '' : ')';
      return `${weight}${s.content}${suffix}`;
    }).join('\n\n') || '';
    console.log('Fetched slide content for cover generation:', slideContent ? `${slideContent.length} chars` : 'No slides found')

    // Allow regeneration - don't check if illustration already exists
    // This enables the regenerate functionality

    // Helper function to safely convert large images to base64
    const safeBase64Encode = (uint8Array: Uint8Array): string => {
      const chunkSize = 0x8000; // 32KB chunks
      let result = '';
      
      for (let i = 0; i < uint8Array.length; i += chunkSize) {
        const chunk = uint8Array.subarray(i, i + chunkSize);
        result += String.fromCharCode(...chunk);
      }
      
      return btoa(result);
    };

    // Model configuration is now defined at the top of the function (line ~77)

    // Check if user is super admin (bypass credit deduction)
    // Skip RPC call for service-role calls to avoid 'invalid UUID' errors
    // System calls never bypass credits: the feed owner pays (shadow-metered until billing_enforce is on).
    let isSuperAdmin = false
    const payerId: string | null = isServiceRole ? await topicOwner(supabase, topicId) : userId
    prepTopicId = topicId ?? null
    prepPayerId = payerId
    // Reference pictures come from the feed's style card (its own, or the house covers), sent at a
    // smaller size. Loaded before charging because a picture with references costs more to draw.
    const smallerReferences = await smallerReferencesFor(supabase)
    const referenceUrls = modelConfig.provider === 'openai' && model.startsWith('gpt-image-2') && topicId
      ? cardReferenceUrls(styleCard, topicId, Deno.env.get('SUPABASE_URL') ?? '', HOUSE_STYLE_REFERENCE_URLS)
      : []
    let styleReferences: StyleReferenceBlob[] = referenceUrls.length > 0 ? await loadStyleReferences(referenceUrls, referenceWidth(smallerReferences)) : []
    console.log('picture reference setting', { smallerReferences, referenceWidth: referenceWidth(smallerReferences) ?? 'full' })
    // The batch route cannot send reference pictures, so a feed that uses them is always drawn straight away.
    if (styleReferences.length > 0) useBatch = false
    // One price list for owner and Autopilot pictures alike (rateCard.ts).
    const pictureTier = tierForModel(model)
    const pricedSmallerReferences = smallerReferences && styleReferences.every((r) => r.width === 768)
    const chargeCredits = illustrationStyle === 'satirical'
      ? pictureCredits({ tier: 'standard', references: styleReferences.length > 0, smallerReferences: pricedSmallerReferences, satirical: true })
      : pictureTier ? pictureCredits({ tier: pictureTier, references: styleReferences.length > 0, smallerReferences: pricedSmallerReferences }) : modelConfig.credits
    if (!isServiceRole) {
      const { data: hasAdminRole } = await supabase.rpc('has_role', {
        _user_id: userId,
        _role: 'superadmin'
      })
      isSuperAdmin = hasAdminRole === true
    }
    // Regeneration cap: stop runaway repeat generations on a single story.
    const currentRegenCount = Number((story as any).illustration_regen_count ?? 0)
    const isRegeneration = Boolean((story as any).cover_illustration_url)
    if (isRegeneration && !isPreview && !isSuperAdmin && !isServiceRole && currentRegenCount >= MAX_ILLUSTRATION_REGENERATIONS) {
      return new Response(
        JSON.stringify({
          error: `This story has already been regenerated ${currentRegenCount} times. Edit the story or ask the product owner to lift the limit.`,
          code: 'regeneration_limit_reached',
          regenerations: currentRegenCount,
          limit: MAX_ILLUSTRATION_REGENERATIONS,
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Single-flight: one picture job per story. A second job skips before any credit or AI call;
    // automated jobs never redraw a story that already has a picture.
    // A preview never touches the story, so it takes no claim.
    if (!isPreview) {
      const { data: claim, error: claimError } = await supabase.rpc('claim_story_illustration', {
        p_story_id: storyId, p_regenerate: !isAutomated,
      })
      if (claimError) throw claimError
      if (!claim) {
        return new Response(
          JSON.stringify({ success: false, skipped: true, code: 'already_in_progress', error: 'A picture for this story is already being drawn.' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      claimId = claim as string
      claimStoryId = storyId
    }

    let creditResult = null
    
    // Track fallback usage to inform the user
    let usedFallback = false
    let fallbackReason = ''
    let fallbackModel = ''

    // Reserve credits atomically; settle only after the finished image is saved.
    let systemCharge = false
    if (isServiceRole) {
      if (!payerId) console.warn(`No feed owner found for story ${storyId}; metered as no_owner`)
      else if (await isBillingEnforced(supabase, payerId)) {
        const { data: acct } = await supabase.from('user_credits').select('billing_exempt').eq('user_id', payerId).maybeSingle()
        systemCharge = acct?.billing_exempt !== true
      }
    }
    // Agency feeds pay from the agency ledger (meterUsage), never from a person's credits.
    const agencyState = await agencyFeedState(supabase, topicId)
    if (agencyState.agency && agencyState.pause) {
      return new Response(JSON.stringify({ error: AGENCY_PAUSE_MESSAGES[agencyState.pause] ?? 'Paused', paused: agencyState.pause }),
        { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    if (!agencyState.agency && ((!isServiceRole && !isSuperAdmin) || systemCharge)) {
      reservationKey = `image:${storyId}:${claimId ?? `preview:${crypto.randomUUID()}`}`
      reservedUserId = payerId!
      const { data: result, error: creditError } = await supabase.rpc('reserve_user_credits', {
        p_user_id: payerId,
        p_amount: chargeCredits,
        p_idempotency_key: reservationKey,
        p_description: `Story illustration generation (${model})`,
        p_story_id: storyId
      })

      creditResult = result

      if (creditError || !creditResult?.success) {
        return new Response(
          JSON.stringify({ 
            error: creditResult?.error || 'Could not reserve credits',
            credits_required: chargeCredits
          }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
    }

    // Analyze story tone, extract location details, and subject matter using shared helpers
    const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY') || ''
    const prepStart = Date.now()

    // Run tone analysis and location extraction in parallel
    const [storyTone, locationDetails] = await Promise.all([
      analyzeStoryTone(slides || [], OPENAI_API_KEY, prepMeter),
      extractLocationDetails(slides || [], OPENAI_API_KEY, topicLandmarks, topicRegion, topicLandmarkDescriptions, prepMeter)
    ]);
    
    console.log(`Story tone: ${storyTone}`)
    if (locationDetails) {
      console.log(`Location identified: ${locationDetails}`)
    }

    // Which saved place photographs (if any) match the place this story is about
    const subjectPhotoUrls: string[] = []
    if (locationDetails && topicLandmarkPhotos) {
      // Only the place this story is actually about: whole-word match on the
      // named place (the text before the bracketed description), longest wins.
      const placeName = locationDetails.split('(')[0].trim() || locationDetails
      const candidates = Object.keys(topicLandmarkPhotos).filter(
        (p) => Array.isArray(topicLandmarkPhotos![p]) && topicLandmarkPhotos![p].length > 0
      )
      const bestPlace = matchPlaceName(placeName, candidates)
      if (bestPlace) {
        for (const photo of topicLandmarkPhotos[bestPlace]) {
          const url = (photo as any)?.url
          if (typeof url === 'string' && url) subjectPhotoUrls.push(url)
        }
        console.log(`🏛️ Place photos matched: ${bestPlace}`)
      }
    }
    if (subjectPhotoUrls.length > 0) {
      console.log(`🏛️ ${subjectPhotoUrls.length} reference photo(s) matched for this story's place`)
    }
    
    
    // Extract subject matter with location context
    let subjectMatter = await extractSubjectMatter(
      slides || [],
      OPENAI_API_KEY,
      story.title,
      locationDetails,
      sceneDirection(pictureBrief(String(storyId))),
      prepMeter
    )
    // Prompt title: brand-safe feeds never pass names of characters, games or brands to the artist.
    const promptTitle: string = brandSafePictures ? 'An abstract cover picture' : (story.title || '')
    if (brandSafePictures) {
      subjectMatter = 'an abstract, non-figurative arrangement of simple geometric shapes and flat colour fields that suggests the general mood of the story, with no creatures, characters, people, products, game items or logos'
    }

    const prepMs = Date.now() - prepStart
    console.log(`⏱️ Prompt pre-processing took ${prepMs}ms`)

    // Kick off animation suggestions now so the call overlaps image generation
    // instead of adding latency after it. Same call, same cost, awaited later.
    // Only for the owner's own pictures: Autopilot pictures are almost never animated, and a preview is never kept.
    const animationSuggestionsPromise = isAutomated || isPreview
      ? Promise.resolve([] as string[])
      : generateAnimationSuggestions(
          subjectMatter,
          story.title || story.headline || '',
          OPENAI_API_KEY,
          prepMeter
        ).catch(() => [] as string[])

    // Build appropriate prompt based on illustration style, passing region and location hint for place accuracy
    // The four newer styles get their own complete prompt: appending a sentence to the
    // house (risograph) prompt produced near-identical covers.
    const placeLine = locationDetails ? ` Location: ${locationDetails}.` : (topicRegion ? ` Set in ${topicRegion}.` : '')
    const customStylePrompt = customStyleBrief(illustrationStyle, subjectMatter, promptTitle, placeLine, primaryColor)

    // Satirical: an LLM writes the joke first, then the artist draws it.
    // Tragic stories are declined by the gag writer and fall back to house style.
    let satiricalPrompt: string | null = null
    if (illustrationStyle === 'satirical') {
      const gagText = await generateSatiricalGag((slides || []) as any, OPENAI_API_KEY, story.title, prepMeter)
      if (gagText) {
        satiricalPrompt = buildSatiricalPrompt(gagText)
        const field = (key: string) =>
          gagText.match(new RegExp(`${key}:\\s*(.+?)(?=\\n[A-Z]+:|$)`, 's'))?.[1]?.trim() || null
        satiricalGag = { target: field('TARGET'), irony: field('IRONY'), gag: field('GAG'), scene: field('SCENE') || gagText }
      } else {
        console.log('Satirical gag declined — falling back to house illustrative style')
        satiricalDeclined = true
        illustrationStyle = 'editorial_illustrative'
      }
    }

    let illustrationPrompt = satiricalPrompt ?? customStylePrompt
      ?? (illustrationStyle === 'editorial_photographic'
        ? buildPhotographicPrompt(storyTone, subjectMatter, promptTitle, primaryColor, topicRegion, locationDetails)
        : buildIllustrativePrompt(storyTone, subjectMatter, promptTitle, primaryColor, topicRegion, locationDetails, illustrativeVariantForQuality(modelConfig.quality)))

    if (!brandSafePictures && !satiricalPrompt) illustrationPrompt += compositionRule(pictureBrief(String(storyId)))
    if (colourSet && illustrationStyle !== 'editorial_photographic') illustrationPrompt += colourSetRule(colourSet)
    // What the owner wrote on the style card; a card left at its look's own wording adds nothing.
    illustrationPrompt += cardPromptLines(styleCard)
    illustrationPrompt = `${illustrationPrompt} ${TRADEMARK_RULE}`
    console.log(`Using ${illustrationStyle} style prompt for model ${model}`)
    console.log('Prompt preview:', illustrationPrompt.substring(0, 200) + '...')

    // Define expression instruction based on story tone (used by all providers)
    const expressionInstruction = storyTone === 'serious' 
      ? 'realistic and journalistic depiction'
      : storyTone === 'urgent'
      ? 'dynamic and impactful composition'
      : storyTone === 'positive'
      ? 'optimistic and uplifting visual'
      : storyTone === 'neutral'
      ? 'balanced and informative representation'
      : 'appropriate editorial treatment';

    // Generate image based on selected model
    const startTime = Date.now()
    let imageBase64: string
    let generationTime: number

    // MidJourney via KIE API (experimental)
    if (modelConfig.provider === 'midjourney') {
      console.log(`Generating with MidJourney via KIE API (speed: ${modelConfig.speed})...`);
      
      const KIE_API_KEY = Deno.env.get('KIE_AI_API_KEY');
      if (!KIE_API_KEY) {
        throw new Error('KIE_AI_API_KEY not configured - MidJourney generation unavailable');
      }

      // Build MidJourney-optimized prompt
      const mjPrompt = `${modelConfig.stylePrefix}${subjectMatter}. ${promptTitle}. ${expressionInstruction}. ${TRADEMARK_RULE} --ar 3:2 --v 7 --quality 1 --style raw`;
      console.log('MidJourney prompt:', mjPrompt.substring(0, 200) + '...');

      // Start generation with KIE API
      const mjResponse = await fetch('https://api.kie.ai/api/v1/mj/generate', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${KIE_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          taskType: 'mj_txt2img',
          prompt: mjPrompt,
          speed: modelConfig.speed || 'relaxed',
          aspectRatio: '3:2',
          version: '7'
        }),
      });

      if (!mjResponse.ok) {
        const errorText = await mjResponse.text();
        console.error('MidJourney API error:', errorText);
        throw new Error(`MidJourney generation failed: ${mjResponse.status}`);
      }

      const mjData = await mjResponse.json();
      console.log('MidJourney response:', JSON.stringify(mjData).substring(0, 300));

      if (mjData.code !== 200 || !mjData.data?.taskId) {
        throw new Error(`MidJourney API error: ${mjData.msg || 'Unknown error'}`);
      }

      const taskId = mjData.data.taskId;
      let imageUrl: string | null = null;

      // Poll for completion (max 3 minutes)
      let attempts = 0;
      const maxAttempts = 36; // 3 minutes at 5 second intervals

      while (attempts < maxAttempts && !imageUrl) {
        await new Promise(resolve => setTimeout(resolve, 5000));

        const statusResponse = await fetch(`https://api.kie.ai/api/v1/mj/record-info?taskId=${taskId}`, {
          headers: { 'Authorization': `Bearer ${KIE_API_KEY}` },
        });

        if (statusResponse.ok) {
          const statusData = await statusResponse.json();
          console.log(`MidJourney poll ${attempts + 1}: successFlag=${statusData.data?.successFlag}`);

          if (statusData.code === 200 && statusData.data?.successFlag === 1) {
            const resultUrls = statusData.data.resultInfoJson?.resultUrls;
            if (resultUrls && resultUrls.length > 0) {
              imageUrl = resultUrls[0].resultUrl;
              break;
            }
          } else if (statusData.data?.successFlag === -1) {
            throw new Error(`MidJourney generation failed: ${statusData.data?.failReason || 'Unknown error'}`);
          }
        }
        attempts++;
      }

      if (!imageUrl) {
        throw new Error('MidJourney generation timed out after 3 minutes');
      }

      // Download the generated image
      console.log('Downloading MidJourney image...');
      const imageResponse = await fetch(imageUrl);
      if (!imageResponse.ok) {
        throw new Error(`Failed to download MidJourney image: ${imageResponse.status}`);
      }

      const imageBlob = await imageResponse.blob();
      const arrayBuffer = await imageBlob.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      imageBase64 = safeBase64Encode(uint8Array);
      generationTime = Date.now() - startTime;
      console.log(`MidJourney generation completed in ${generationTime}ms`);

    } else if (modelConfig.provider === 'replicate-flux') {
      // FLUX.1-dev via Replicate - Standard quality tier
      console.log('Generating with FLUX.1-dev via Replicate...');
      console.log('🎨 Using FLUX-specific simplified prompt strategy');
      
      // FLUX-specific prompt with quantified constraints and explicit bans
      const fluxPrompt = `MANDATORY STYLE RULES (FLUX MUST FOLLOW):
1. COLORS: Deep ink (${deepInkFor(primaryColor)}, dark shade of the accent hue, never pure black) + Primary Accent (${primaryColor}) + one small foil (${foilInkFor(primaryColor)}) on ONE shape only - no gray fills, no other colors
2. ACCENT LIMIT: Apply primary color to EXACTLY 2-3 small objects maximum (one window, one door, one sign) - NOT on multiple storefronts
3. LINE WORK: Thick outer contours ONLY - NO window panes, NO brick texture, NO roof tiles, NO interior architectural detail
4. SHADOWS: Solid deep-ink fills ONLY - NO crosshatching, NO halftone dots, NO texture patterns
5. ROADS: Solid white ONLY - NO perspective lines, NO road markings, NO surface texture
6. PEOPLE: Faces built from flat shadow shapes only - two small darker-tint shapes for eyes, one for the mouth, a hair shape. NO lines on faces, NO eye whites, NO pupils, NO teeth, NO fingers
7. COMPOSITION: Edge-to-edge on a pure white background (never cream or yellowed) - NO border or frame - NO text anywhere

SUBJECT: ${subjectMatter}

STORY: "${promptTitle}"

VISUAL EXECUTION CHECKLIST:
✓ Bold deep-ink outlines (2-4px weight) defining building shapes
✓ Solid deep-ink shadows under eaves and doorways
✓ 2-3 small accent elements in ${primaryColor} (e.g. one awning, one door, one window box)
✓ Simplified building facades - NO individual bricks, NO window frames, NO decorative molding
✓ Clean white road surface with NO markings
✓ Maximum 20-30 total line strokes for entire composition

TONE: ${storyTone.toUpperCase()} - ${expressionInstruction}

WHAT TO AVOID (CRITICAL):
❌ Multiple green storefronts (causes visual chaos)
❌ Window pane dividers and glass reflections
❌ Brick/tile texture patterns
❌ Perspective construction lines on roads
❌ Interior architectural details (molding, frames, panels)
❌ Pure black, or any color other than the deep ink, ${primaryColor} and the one foil shape
❌ Cream or yellowed background, borders, frames or margins

Style benchmark: Think flat vector illustration with maximum 30 line strokes total.

${TRADEMARK_RULE}`;
      
      const REPLICATE_API_KEY = Deno.env.get('REPLICATE_API_KEY');
      if (!REPLICATE_API_KEY) {
        throw new Error('REPLICATE_API_KEY not configured');
      }

      // Start generation with FLUX.1-dev (Replicate models endpoint)
      const createResponse = await fetch('https://api.replicate.com/v1/models/black-forest-labs/flux-dev/predictions', {
        method: 'POST',
        headers: {
          'Authorization': `Token ${REPLICATE_API_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'wait=60'
        },
        body: JSON.stringify({
          input: {
            prompt: fluxPrompt,
            aspect_ratio: '3:2',
            num_outputs: 1,
            num_inference_steps: 28,
            output_format: 'png',
            output_quality: 90,
            go_fast: true
          }
        }),
      });

      if (!createResponse.ok) {
        const errorText = await createResponse.text();
        console.error('Replicate creation error:', errorText);
        throw new Error(`Replicate API error: ${createResponse.status}`);
      }

      const prediction = await createResponse.json();
      const predictionId = prediction.id;
      console.log('Replicate prediction started:', predictionId);

      // Poll for completion (max 90 seconds for quality generation)
      let attempts = 0;
      const maxAttempts = 90;
      let finalPrediction;

      while (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        const statusResponse = await fetch(`https://api.replicate.com/v1/predictions/${predictionId}`, {
          headers: {
            'Authorization': `Token ${REPLICATE_API_KEY}`,
          },
        });

        if (!statusResponse.ok) {
          throw new Error(`Replicate status check failed: ${statusResponse.status}`);
        }

        finalPrediction = await statusResponse.json();
        console.log(`Replicate status (attempt ${attempts + 1}):`, finalPrediction.status);

        if (finalPrediction.status === 'succeeded') {
          break;
        } else if (finalPrediction.status === 'failed' || finalPrediction.status === 'canceled') {
          throw new Error(`Replicate generation failed: ${finalPrediction.error || 'Unknown error'}`);
        }

        attempts++;
      }

      if (!finalPrediction || finalPrediction.status !== 'succeeded') {
        throw new Error('Replicate generation timeout - please try again');
      }

      // Get image URL from output
      const imageUrl = finalPrediction.output?.[0];
      if (!imageUrl) {
        throw new Error('No image URL in Replicate response');
      }

      console.log('Fetching generated image from:', imageUrl);
      const imageResponse = await fetch(imageUrl);
      if (!imageResponse.ok) {
        throw new Error(`Failed to fetch generated image: ${imageResponse.status}`);
      }

      const imageBlob = await imageResponse.blob();
      const arrayBuffer = await imageBlob.arrayBuffer();
      const uint8Array = new Uint8Array(arrayBuffer);
      imageBase64 = safeBase64Encode(uint8Array);


    } else if (modelConfig.provider === 'openai') {
      // Strip the trailing quality suffix to get the real OpenAI model name.
      const openaiModelName = model.startsWith('gpt-image-2.5-sunburst')
        ? 'gpt-image-2.5-sunburst'
        : model.startsWith('gpt-image-2.5-flare')
          ? 'gpt-image-2.5-flare'
          : model.startsWith('gpt-image-2')
            ? 'gpt-image-2'
            : model.startsWith('gpt-image-1.5')
              ? 'gpt-image-1.5'
              : 'gpt-image-1';

      console.log(`Generating with OpenAI ${openaiModelName}...`);

      const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
      if (!OPENAI_API_KEY) {
        throw new Error('OPENAI_API_KEY not configured');
      }

      // Discounted overnight route for backlog stories only (50% cheaper).
      // Fail-open: any problem here falls straight through to immediate generation.
      if (useBatch) {
        try {
          const customId = `story-${storyId}-${Date.now()}`
          const jsonl = JSON.stringify({
            custom_id: customId,
            method: 'POST',
            url: '/v1/images/generations',
            body: {
              model: openaiModelName,
              prompt: illustrationPrompt,
              n: 1,
              size: '1536x1024',
              quality: modelConfig.quality || 'medium',
              output_format: 'webp',
              output_compression: 70,
            },
          }) + '\n'

          const fileForm = new FormData()
          fileForm.append('purpose', 'batch')
          fileForm.append('file', new Blob([jsonl], { type: 'application/jsonl' }), `${customId}.jsonl`)

          const fileRes = await fetch('https://api.openai.com/v1/files', {
            method: 'POST',
            headers: { Authorization: `Bearer ${OPENAI_API_KEY}` },
            body: fileForm,
          })
          if (!fileRes.ok) throw new Error(`file upload failed: ${fileRes.status} ${await fileRes.text()}`)
          const fileJson = await fileRes.json()

          const batchRes = await fetch('https://api.openai.com/v1/batches', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${OPENAI_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              input_file_id: fileJson.id,
              endpoint: '/v1/images/generations',
              completion_window: '24h',
            }),
          })
          if (!batchRes.ok) throw new Error(`batch create failed: ${batchRes.status} ${await batchRes.text()}`)
          const batchJson = await batchRes.json()

          await supabase.from('illustration_batch_jobs').insert({
            story_id: storyId,
            topic_id: topicId ?? null,
            batch_id: batchJson.id,
            custom_id: customId,
            model,
            prompt: illustrationPrompt,
            status: 'submitted',
          })

          await meterUsage(supabase, {
            payerId, topicId, actor: isServiceRole ? 'system' : 'user', kind: 'picture',
            credits: chargeCredits, refId: storyId, charged: Boolean(reservedUserId && reservationKey),
          })
          console.log(`🕒 Queued batch illustration for story ${storyId} (batch ${batchJson.id})`)

          if (reservedUserId && reservationKey) {
            const { data: settlement, error: settlementError } = await supabase.rpc('settle_credit_reservation', {
              p_user_id: reservedUserId,
              p_idempotency_key: reservationKey,
            })
            if (settlementError || !settlement?.success) throw settlementError || new Error('Could not settle batch credit reservation')
            reservationSettled = true
          }

          keepClaim = true // batch poller finishes it; the claim expires after 10 minutes
          return new Response(
            JSON.stringify({
              success: true,
              queued: true,
              batch_id: batchJson.id,
              message: 'Illustration queued on the discounted batch route.',
            }),
            { status: 202, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        } catch (batchError) {
          console.warn('Batch submission failed, falling back to immediate generation:', batchError)
        }
      }

      console.log('📸 OpenAI request parameters:', {
        model: openaiModelName,
        size: '1536x1024',
        quality: modelConfig.quality || 'medium',
        promptLength: illustrationPrompt.length
      });

      // House style references: attached only for GPT Image 2 and later, via the
      // image-edits route. Fail-open — if nothing loads we use plain generation,
      // exactly as before.
      // Only the default house look uses the reference covers — otherwise they
      // force every style back to the same risograph treatment.
      // A satirical story the joke writer declined is drawn in the house look, with the house covers.
      if (satiricalDeclined && styleReferences.length === 0 && styleCard.references === null) {
        styleReferences = await loadStyleReferences(HOUSE_STYLE_REFERENCE_URLS.slice(0, 2), referenceWidth(smallerReferences));
      }
      if (styleReferences.length > 0) {
        console.log(`🎨 Attaching ${styleReferences.length} house style reference(s)`);
      }

      // Photographs of the real place, when the owner has saved some and the
      // story is about that place. Style still comes from the covers above.
      const subjectReferences = styleReferences.length > 0 && subjectPhotoUrls.length > 0
        ? await loadReferenceImagesFromUrls(subjectPhotoUrls.slice(0, 2), 'subject')
        : [];
      if (subjectReferences.length > 0) {
        console.log(`🏛️ Attaching ${subjectReferences.length} place photo reference(s)`);
      }

      // Transient upstream/Cloudflare failures (5xx, 520) are common on image
      // generation. Retry with backoff instead of failing the whole job.
      const requestOpenAIImage = () => {
        if (styleReferences.length > 0) {
          const form = new FormData();
          form.append('model', openaiModelName);
          form.append(
            'prompt',
            `${illustrationPrompt}${STYLE_REFERENCE_NOTE}${subjectReferences.length > 0 ? SUBJECT_REFERENCE_NOTE : ''}`,
          );
          form.append('n', '1');
          form.append('size', '1536x1024');
          form.append('quality', modelConfig.quality || 'medium');
          form.append('output_format', 'webp');
          form.append('output_compression', '70');
          for (const ref of [...styleReferences.slice(0, 3), ...subjectReferences]) {
            form.append('image[]', ref.blob, ref.name);
          }
          return fetch('https://api.openai.com/v1/images/edits', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${OPENAI_API_KEY}` },
            body: form,
          });
        }

        return fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${OPENAI_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: openaiModelName,
            prompt: illustrationPrompt,
            n: 1,
            size: '1536x1024', // Landscape aspect ratio for feed UI
            quality: modelConfig.quality || 'medium',
            output_format: 'webp', // WebP is ~70% smaller than PNG
            output_compression: 70 // Increased compression for <500KB target (WhatsApp limit is 600KB)
          }),
        });
      };

      let openaiResponse = await requestOpenAIImage();
      for (let attempt = 1; attempt <= 3 && openaiResponse.status >= 500; attempt++) {
        const backoffMs = attempt * 4000;
        console.warn(`⚠️ OpenAI image call returned ${openaiResponse.status} - retry ${attempt}/3 in ${backoffMs}ms`);
        await new Promise((r) => setTimeout(r, backoffMs));
        openaiResponse = await requestOpenAIImage();
      }

      if (!openaiResponse.ok) {
        const errorText = await openaiResponse.text();
        console.error('OpenAI API error response:', errorText);
        console.error('Request parameters:', JSON.stringify({
          model: openaiModelName,
          size: '1536x1024',
          quality: modelConfig.quality || 'medium',
          output_format: 'png'
        }));
        
        // Try to parse error details
        let errorJson;
        try {
          errorJson = JSON.parse(errorText);
          console.error('Parsed error:', JSON.stringify(errorJson, null, 2));
        } catch {
          throw new Error(`OpenAI API error: ${openaiResponse.status} - ${errorText}`);
        }

        // Handle moderation blocks with automatic fallback to Gemini
        if (errorJson?.error?.code === 'moderation_blocked') {
          console.warn('⚠️ OpenAI moderation blocked prompt - this appears to be a false positive');
          console.warn('📝 Blocked prompt preview:', illustrationPrompt.substring(0, 300));
          
          // Automatically fall back to Replicate FLUX (Gemini removed from codebase)
          console.log('🔄 Automatically falling back to Replicate FLUX image generation...');
          usedFallback = true
          fallbackReason = 'OpenAI content moderation blocked this prompt (likely due to a celebrity name or sensitive topic). Image generated using Replicate FLUX fallback.'
          fallbackModel = 'Replicate FLUX'
          
          const REPLICATE_API_KEY = Deno.env.get('REPLICATE_API_KEY');
          if (!REPLICATE_API_KEY) {
            throw new Error('OpenAI moderation blocked and Replicate not configured. Please configure REPLICATE_API_KEY.');
          }

          // FLUX-specific prompt (simplified for reliability)
          const fluxFallbackPrompt = `Editorial illustration for news story. Subject: ${subjectMatter}. Story: "${promptTitle}". Style: Clean editorial illustration with bold outlines in ${deepInkFor(primaryColor)} (a dark shade of the accent, never pure black) and ${primaryColor} accent color, with one small ${foilInkFor(primaryColor)} shape, on a pure white background. Tone: ${storyTone}. No text. No border or frame. ${TRADEMARK_RULE}`;

          const fluxResponse = await fetch('https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions', {
            method: 'POST',
            headers: {
              'Authorization': `Token ${REPLICATE_API_KEY}`,
              'Content-Type': 'application/json',
              'Prefer': 'wait=60'
            },
            body: JSON.stringify({
              input: {
                prompt: fluxFallbackPrompt,
                aspect_ratio: '3:2',
                num_outputs: 1,
                output_format: 'png',
                go_fast: true
              }
            }),
          });

          if (!fluxResponse.ok) {
            const fluxErrorText = await fluxResponse.text();
            console.error('Replicate FLUX fallback failed:', fluxErrorText);
            throw new Error('All image generation providers failed. Please try again later or contact support.');
          }

          const fluxPrediction = await fluxResponse.json();
          const fluxPredictionId = fluxPrediction.id;
          console.log('Replicate FLUX fallback prediction started:', fluxPredictionId);

          // Poll for completion (max 60 seconds)
          let fluxAttempts = 0;
          const fluxMaxAttempts = 60;
          let finalFluxPrediction;

          while (fluxAttempts < fluxMaxAttempts) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            
            const statusResponse = await fetch(`https://api.replicate.com/v1/predictions/${fluxPredictionId}`, {
              headers: { 'Authorization': `Token ${REPLICATE_API_KEY}` },
            });

            if (!statusResponse.ok) {
              throw new Error(`Replicate status check failed: ${statusResponse.status}`);
            }

            finalFluxPrediction = await statusResponse.json();
            console.log(`Replicate FLUX status (attempt ${fluxAttempts + 1}):`, finalFluxPrediction.status);

            if (finalFluxPrediction.status === 'succeeded') break;
            if (finalFluxPrediction.status === 'failed' || finalFluxPrediction.status === 'canceled') {
              throw new Error(`Replicate FLUX generation failed: ${finalFluxPrediction.error || 'Unknown error'}`);
            }

            fluxAttempts++;
          }

          if (!finalFluxPrediction || finalFluxPrediction.status !== 'succeeded') {
            throw new Error('Replicate FLUX generation timeout');
          }

          const fluxImageUrl = finalFluxPrediction.output?.[0];
          if (!fluxImageUrl) {
            throw new Error('No image URL in Replicate FLUX response');
          }

          console.log('Fetching FLUX fallback image from:', fluxImageUrl);
          const fluxImageResponse = await fetch(fluxImageUrl);
          if (!fluxImageResponse.ok) {
            throw new Error(`Failed to fetch FLUX image: ${fluxImageResponse.status}`);
          }

          const fluxImageBlob = await fluxImageResponse.blob();
          const fluxArrayBuffer = await fluxImageBlob.arrayBuffer();
          const fluxUint8Array = new Uint8Array(fluxArrayBuffer);
          imageBase64 = safeBase64Encode(fluxUint8Array);
          
          console.log('✅ Successfully generated image using Replicate FLUX fallback');
          
        } else {
          // Other OpenAI errors
          throw new Error(`OpenAI API error: ${openaiResponse.status} - ${errorJson.error?.message || errorText}`);
        }
      } else {
        // Success path - parse response
        const openaiData = await openaiResponse.json();
        // True cost from token usage (prompt text + reference images in + image out).
        const u = openaiData?.usage;
        if (u && typeof u === 'object') {
          const textIn = Number(u.input_tokens_details?.text_tokens ?? 0);
          const imageIn = Number(u.input_tokens_details?.image_tokens ?? 0);
          const out = Number(u.output_tokens ?? 0);
          measuredImageCostUsd = imageTokenCostUsd(textIn, imageIn, out);
          measuredTokens = textIn + imageIn + out;
          console.log(`💵 Image tokens: text ${textIn}, ref images ${imageIn}, out ${out} → $${measuredImageCostUsd.toFixed(4)}`);
        }
        console.log('OpenAI response received');

        // GPT-Image-1 returns base64 by default
        const base64Data = openaiData.data?.[0]?.b64_json;
        if (!base64Data) {
          throw new Error('No image data in OpenAI response');
        }

        imageBase64 = base64Data;
      }

    } else if (modelConfig.provider === 'replicate-flux-pro') {
      // FLUX 1.1 Pro via Replicate - Premium photographic tier
      console.log('Generating with FLUX 1.1 Pro via Replicate...');
      
      const REPLICATE_API_TOKEN = Deno.env.get('REPLICATE_API_TOKEN');
      if (!REPLICATE_API_TOKEN) {
        throw new Error('REPLICATE_API_TOKEN not configured');
      }

      // Start prediction with 30s timeout
      const predictionTimeout = 30000 // 30 seconds max
      const predictionStartTime = Date.now()

      const predictionResponse = await fetch('https://api.replicate.com/v1/predictions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${REPLICATE_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          version: 'black-forest-labs/flux-1.1-pro', // FLUX 1.1 Pro model
          input: {
            prompt: illustrationPrompt,
            aspect_ratio: '3:2', // Landscape photojournalism standard
            output_format: 'webp',
            output_quality: 90,
            safety_tolerance: 2, // Allow editorial news content
          },
        }),
      });

      if (!predictionResponse.ok) {
        const errorText = await predictionResponse.text();
        console.error('FLUX 1.1 Pro API error response:', errorText);
        
        // Classify errors for better user feedback
        if (predictionResponse.status === 429) {
          throw new Error('Replicate rate limit exceeded. Please try again in a few moments.');
        } else if (predictionResponse.status === 401) {
          throw new Error('Replicate authentication failed. API token may be invalid.');
        } else if (predictionResponse.status === 503) {
          throw new Error('FLUX service temporarily unavailable. Please try again later.');
        }
        
        throw new Error(`FLUX 1.1 Pro API error: ${predictionResponse.status} - ${errorText}`);
      }

      const prediction = await predictionResponse.json();
      const predictionId = prediction.id;
      
      console.log(`FLUX 1.1 Pro prediction started: ${predictionId}`);
      
      // Log prediction ID for debugging
      try {
        await supabase
          .from('system_logs')
          .insert({
            level: 'info',
            message: 'FLUX 1.1 Pro generation started',
            context: {
              story_id: storyId,
              prediction_id: predictionId,
              model: 'flux-1.1-pro',
              illustration_style: illustrationStyle
            },
            function_name: 'story-illustrator'
          });
      } catch (logError) {
        console.warn('Failed to log prediction start (non-critical):', logError);
      }

      // Poll for completion with timeout
      let fluxResult = prediction;
      while (fluxResult.status !== 'succeeded' && fluxResult.status !== 'failed') {
        if (Date.now() - predictionStartTime > predictionTimeout) {
          throw new Error('FLUX generation timed out after 30 seconds. Please try again.');
        }

        await new Promise(resolve => setTimeout(resolve, 1000)); // Poll every 1 second
        
        const statusResponse = await fetch(`https://api.replicate.com/v1/predictions/${predictionId}`, {
          headers: {
            'Authorization': `Bearer ${REPLICATE_API_TOKEN}`,
          },
        });

        if (!statusResponse.ok) {
          throw new Error(`Failed to check FLUX generation status: ${statusResponse.status}`);
        }

        fluxResult = await statusResponse.json();
        console.log(`FLUX status: ${fluxResult.status}`);
      }

      if (fluxResult.status === 'failed') {
        console.error('FLUX generation failed:', fluxResult.error);
        throw new Error(`FLUX generation failed: ${fluxResult.error || 'Unknown error'}`);
      }

      // Get the generated image URL (output can be string or array)
      const fluxImageUrl = Array.isArray(fluxResult.output) 
        ? fluxResult.output[0] 
        : fluxResult.output;
      
      if (!fluxImageUrl) {
        throw new Error('No image URL in FLUX response');
      }

      console.log('Downloading FLUX image from:', fluxImageUrl);

      // Download the image
      const imageResponse = await fetch(fluxImageUrl);
      if (!imageResponse.ok) {
        throw new Error(`Failed to download FLUX image: ${imageResponse.status}`);
      }

      const imageArrayBuffer = await imageResponse.arrayBuffer();
      const uint8Array = new Uint8Array(imageArrayBuffer);
      
      // Convert to base64
      imageBase64 = safeBase64Encode(uint8Array);
      console.log('FLUX image downloaded and converted to base64');

    } else {
      throw new Error(`Unsupported provider: ${modelConfig.provider}`);
    }

    generationTime = Date.now() - startTime
    
    // Calculate actual cost based on provider actually used (handles fallbacks)
    let actualServiceName: string = modelConfig.provider;
    let actualCostUsd: number = measuredImageCostUsd ?? modelConfig.cost;

    if (usedFallback) {
      if (fallbackModel === 'Replicate FLUX') {
        actualServiceName = 'replicate-flux';
        actualCostUsd = modelConfigs['flux-dev']?.cost ?? 0.025;
      }
    }

    // The prep calls for this picture, as one row with their cost.
    await recordPrep()

    // Track API usage (table has no metadata column)
    try {
      const { error: usageError } = await supabase
        .from('api_usage')
        .insert({
          service_name: actualServiceName,
          operation: 'image_generation',
          model: usedFallback ? 'flux-schnell' : model,
          outcome: 'ok',
          cost_usd: actualCostUsd,
          tokens_used: measuredTokens,
          region: null,
          user_id: payerId,
          topic_id: topicId ?? null,
        })

      if (usageError) {
        console.error('Failed to log API usage (this is non-critical):', usageError)
      }
    } catch (error) {
      console.error('API usage logging failed (this is non-critical):', error)
    }

    // Upload to Supabase Storage
    // OpenAI now returns WebP (85% compression) so images are already optimized
    // Gemini/FLUX return PNG but are typically smaller
    if (!imageBase64) {
      throw new Error('No image data to upload')
    }
    
    // Determine content type based on provider
    // OpenAI with webp output_format returns WebP, others return PNG
    const isWebP = modelConfig.provider === 'openai'
    const finalContentType = isWebP ? 'image/webp' : 'image/png'
    const fileExtension = isWebP ? 'webp' : 'png'
    
    let imageData: Uint8Array
    
    try {
      // Convert base64 to Uint8Array
      const binaryString = atob(imageBase64)
      imageData = new Uint8Array(binaryString.length)
      for (let i = 0; i < binaryString.length; i++) {
        imageData[i] = binaryString.charCodeAt(i)
      }
      
      const sizeMB = (imageData.length / 1024 / 1024).toFixed(2)
      const sizeKB = Math.round(imageData.length / 1024)
      console.log(`📊 Image size: ${sizeMB} MB (${sizeKB} KB) - format: ${fileExtension.toUpperCase()}`)
      
    } catch (decodeError) {
      console.error('Base64 decode error:', decodeError)
      throw new Error(`Failed to process image data: ${decodeError instanceof Error ? decodeError.message : String(decodeError)}`)
    }
    
    const fileName = isPreview
      ? `style-previews/${topicId}/${storyId}-${Date.now()}.${fileExtension}`
      : `story-${storyId}-${Date.now()}.${fileExtension}`
    
    try {
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('visuals')
        .upload(fileName, imageData, {
          contentType: finalContentType,
          upsert: false
        })
      
      if (uploadError) {
        throw new Error(`Upload error: ${uploadError.message}`)
      }
      
      console.log(`✅ Uploaded to storage: ${fileName}`)
    } catch (uploadError) {
      console.error('Storage upload error:', uploadError)
      throw new Error(`Failed to upload image: ${uploadError instanceof Error ? uploadError.message : String(uploadError)}`)
    }

    const imageUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/visuals/${fileName}`

    // Animation suggestions were started before image generation, so this
    // usually resolves immediately (no added latency).
    const animationSuggestions = await animationSuggestionsPromise;

    // Record generation metrics (non-critical) so admin can see real cost/latency
    try {
      await supabase.from('image_generation_metrics').insert({
        story_id: storyId,
        topic_id: topicId ?? null,
        model,
        provider: actualServiceName,
        quality: modelConfig.quality ?? null,
        size: modelConfig.provider === 'openai' ? '1536x1024' : null,
        is_automated: isAutomated,
        used_fallback: usedFallback,
        prep_ms: prepMs,
        generation_ms: generationTime,
        total_ms: prepMs + generationTime,
        output_bytes: imageData.length,
        credits: reservedUserId ? chargeCredits : 0,
        cost_usd: actualCostUsd,
      })
    } catch (metricsError) {
      console.warn('Failed to log image generation metrics (non-critical):', metricsError)
    }

    // Update story with illustration, animation suggestions (clearing any existing animation)
    const updateData: Record<string, any> = {
      cover_illustration_url: imageUrl,
      cover_illustration_prompt: illustrationPrompt,
      illustration_generated_at: new Date().toISOString(),
      animated_illustration_url: null,  // Clear animation when new static image is generated
      animation_suggestions: animationSuggestions.length > 0 ? animationSuggestions : null,
      illustration_gag: satiricalGag,
    };

    // The JPG copy for Slack, previews, RSS and email, saved in the same write as the picture.
    if (!isPreview) Object.assign(updateData, await shareFields(supabase, Deno.env.get('SUPABASE_URL') ?? '', imageUrl, fetch, { bytes: imageData, encode: encodeShareJpeg }));

    // Count replacements of an existing image so the soft cap can be enforced.
    if (isRegeneration) {
      updateData.illustration_regen_count = currentRegenCount + 1;
    }
    
    // Only set automation flag if explicitly marked as automated
    if (isAutomated) {
      updateData.is_auto_illustrated = true;
      console.log(`🤖 Setting is_auto_illustrated=true for story ${storyId}`);
    } else {
      console.log(`👤 Manual illustration for story ${storyId} - is_auto_illustrated will remain unchanged`);
    }
    
    // A preview is shown in Settings only: the story keeps its own picture.
    const { error: updateError } = isPreview ? { error: null } : await supabase
      .from('stories')
      .update(updateData)
      .eq('id', storyId)

    if (updateError) {
      throw new Error(`Update error: ${updateError.message}`)
    }

    if (reservedUserId && reservationKey) {
      const { data: settlement, error: settlementError } = await supabase.rpc('settle_credit_reservation', {
        p_user_id: reservedUserId,
        p_idempotency_key: reservationKey,
      })
      if (settlementError || !settlement?.success) throw settlementError || new Error('Could not settle credit reservation')
      reservationSettled = true
      creditResult = settlement
    }

    await meterUsage(supabase, {
      payerId, topicId, actor: isServiceRole ? 'system' : 'user', kind: 'picture',
      credits: chargeCredits, refId: storyId, charged: Boolean(reservedUserId && reservationKey),
    })

    return new Response(
      JSON.stringify({
        success: true,
        illustration_url: imageUrl,
        model: model,
        credits_used: reservedUserId ? chargeCredits : 0,
        new_balance: creditResult?.new_balance || null,
        used_fallback: usedFallback,
        fallback_reason: usedFallback ? fallbackReason : undefined,
        fallback_model: usedFallback ? fallbackModel : undefined,
        style: illustrationStyle,
        preview: isPreview || undefined,
        reference_size: smallerReferences && styleReferences.every((r) => r.width === 768) ? 768 : 'full',
        picture_credits: chargeCredits,
        satirical_declined: satiricalDeclined || undefined,
        gag: satiricalGag || undefined
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Story illustrator error:', error)
    await recordPrep()
    if (reservedUserId && reservationKey && !reservationSettled) {
      const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
      const { error: releaseError } = await supabase.rpc('release_credit_reservation', {
        p_user_id: reservedUserId,
        p_idempotency_key: reservationKey,
        p_reason: 'Image generation did not complete',
      })
      if (releaseError) console.error('Failed to release credit reservation:', releaseError)
    }
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  } finally {
    if (claimId && claimStoryId && !keepClaim) {
      const svc = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
      await svc.rpc('release_story_illustration', { p_story_id: claimStoryId, p_claim_id: claimId })
    }
  }
})
