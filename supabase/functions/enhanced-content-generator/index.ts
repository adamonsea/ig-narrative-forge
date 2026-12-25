import { requireFeedCaller, isSystemCaller } from '../_shared/auth.ts';
import { requireWritingTargets } from './ownership.ts';
import { headlinePlaceEditRule, headlinePlaceRule } from './headlinePlace.ts';
import { topicOwner, meterUsage, logApiUsage, agencyFeedState, AGENCY_PAUSE_MESSAGES } from '../_shared/allowance.ts';
import { topicIdForStory } from '../_shared/auth.ts';
import { isLiveStory } from '../_shared/illustration-gate.ts';
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { stripGeneratedAttribution } from '../_shared/attribution-guard.ts';
import { llmFetch } from '../_shared/llm-router.ts';
import { familySafeVerdict, familySafeReason } from '../_shared/family-safe.ts';
import { storyLengthRules, withinStoryLength, STORY_LENGTH_TOLERANCE } from '../_shared/storyLength.ts';
import { FEATURES } from '../_shared/parked-features.ts';
import { headlineSlides } from '../_shared/sourceHeal.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Article {
  id: string;
  title: string;
  body: string;
  author?: string;
  published_at?: string;
  source_url: string;
  source_id?: string;
  image_url?: string;
  image_credit?: string | null;
  canonical_url?: string;
  word_count: number;
  regional_relevance_score: number;
  content_quality_score: number;
  processing_status: string;
  import_metadata: Record<string, any>;
  topic_id?: string;
}

interface SlideContent {
  slideNumber: number;
  content: string;
  visualPrompt?: string;
  altText: string;
}

const toneGuidance: Record<string, string> = {
  formal: 'Use precise, objective language with strong sourcing and avoid colloquialisms.',
  conversational: 'Use approachable, plain-language explanations that still respect the facts.',
  engaging: 'Use vivid, energetic language while keeping statements grounded in verified facts.',
  satirical: 'Use witty, ironic language that gently mocks while informing. Channel British satirical journalism—think Private Eye meets Blackadder. Employ understatement, clever wordplay, and observational absurdity. Mock institutions and pretension, not vulnerable individuals. Balance humor with factual accuracy.',
  rhyming_couplet: 'Write EVERY slide as a heroic couplet—exactly two lines in iambic pentameter that rhyme at the end. Channel Shakespeare\'s closing couplets, Alexander Pope\'s satirical wit, John Dryden\'s polish, Hilaire Belloc\'s cautionary tales, and Ogden Nash\'s clever brevity. Each couplet must be elegant, memorable, and deliver genuine news while maintaining factual accuracy.'
};

const writingStyleGuidance: Record<string, string> = {
  journalistic: 'Follow the inverted pyramid: lead with the verified headline fact, then key supporting context, and close with impact.',
  educational: 'Teach the reader progressively. Break complex developments into clear, explanatory steps tied to the evidence.',
  listicle: 'Structure each slide around a crisp, scannable takeaway that derives directly from the article.',
  story_driven: 'Lean into narrative pacing with setup, escalation, and resolution while grounding every beat in reported facts.'
};

const expertiseGuidance: Record<string, string> = {
  beginner: 'Assume no prior knowledge—define specialised terms and spell out why each fact matters locally.',
  intermediate: 'Assume general awareness—move quickly to implications while clarifying any advanced terminology.',
  expert: 'Assume deep familiarity—focus on nuanced analysis, data points, and downstream impact without rehashing basics.'
};

const getGuidance = (map: Record<string, string>, key: string, fallback: string) => map[key] || fallback;

// Phrases and habits that instantly read as machine-written copy.
const AI_TELL_PHRASES = [
  'in a move that', 'nestled', 'at the end of the day', 'sparked outrage',
  'leaves residents wondering', 'underscores', 'a stark reminder', 'as the dust settles',
  'in today\'s world', 'it is important to note', 'delve', 'tapestry', 'testament to',
  'plays a crucial role', 'navigating the', 'sends a clear message', 'remains to be seen',
];

const HUMAN_VOICE_RULES = `SOUND HUMAN (non-negotiable):
- BANNED phrases — never use these or close variants: ${AI_TELL_PHRASES.map((p) => `"${p}"`).join(', ')}.
- BANNED construction: "This isn't just X, it's Y" (and any "not only ... but also" rhetorical flourish).
- Do not use three-part lists for rhythm ("faster, cheaper and greener"). Two items, or one specific item, is almost always better.
- No stacked em-dashes. At most one dash across the whole carousel.
- Vary sentence length deliberately. A short fragment is allowed. Two long sentences in a row is not.
- No two slides may open with the same word or the same grammatical shape.
- Never open a slide with a participle ("Following the decision, ...", "Highlighting concerns, ...").
- Prefer the specific noun, name, street, number or date from the article to any general one ("Terminus Road", not "the town centre"; "£1.4m", not "significant funding").
- If the article quotes someone, use their words rather than paraphrasing their view into flat summary.
- Do not use editorialising verbs ("slammed", "blasted", "hit out", "erupted") where the article reports plainly.
- Write like a local reporter filing copy, not like a press release or an explainer.`;

// Chat call with automatic escalation. Requests are routed by the shared LLM router.
// On HTTP 400 we escalate to a genuinely different provider (Lovable AI Gateway),
// not to DeepSeek's "pro" tier — that tier now serves the same V4.1 Flash model,
// so the retry re-ran the identical model and simply billed us twice.
const ESCALATION_MODEL = 'google/gemini-3.8-flash';

async function deepseekChatWithFallback(
  apiKey: string,
  body: Record<string, any>,
  context: string = 'deepseek',
  topicId: string | null = null
): Promise<Response> {
  const primaryModel = body.model ?? 'deepseek-v4-flash';

  const firstResp = await llmFetch(
    { body: { ...body, model: primaryModel } },
    { deepseekApiKey: apiKey, context, topicId }
  );

  if (firstResp.status !== 400) {
    return firstResp;
  }

  // Peek at the error so we log why we fell back, but preserve body for the caller if needed.
  let errSnippet = '';
  try {
    errSnippet = (await firstResp.clone().text()).slice(0, 500);
  } catch { /* ignore */ }
  console.warn(
    `⚠️ [${context}] ${primaryModel} returned 400 — escalating to ${ESCALATION_MODEL}. Detail: ${errSnippet}`
  );

  return await llmFetch(
    { body: { ...body, model: ESCALATION_MODEL } },
    { context: `${context}-escalated`, gatewayOnly: true, topicId }
  );
}

interface PromptTemplate {
  id: string;
  template_name: string;
  category: string;
  tone_type?: string;
  audience_expertise?: string;
  slide_type?: string;
  prompt_content: string;
  variables: Record<string, any>;
  is_active: boolean;
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const openaiApiKey = Deno.env.get('OPENAI_API_KEY')!;
  const deepseekApiKey = Deno.env.get('DEEPSEEK_API_KEY')!;

  console.log('Environment check:', {
    hasSupabaseUrl: !!supabaseUrl,
    hasSupabaseKey: !!supabaseKey,
    hasOpenAIKey: !!openaiApiKey,
    hasDeepSeekKey: !!deepseekApiKey,
  });

  const supabase = createClient(supabaseUrl, supabaseKey);

  // Auto-recover stuck stories (passive self-healing). Touches every feed, so only for system callers.
  if (await isSystemCaller(req, supabase)) try {
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: stuckStories } = await supabase
      .from('stories')
      .select('id, title, article_id, topic_article_id, updated_at')
      .eq('status', 'processing')
      .lt('updated_at', tenMinutesAgo);
    
    if (stuckStories && stuckStories.length > 0) {
      console.log(`🔧 Auto-recovering ${stuckStories.length} stuck stories...`);
      
      // Reset to draft
      await supabase
        .from('stories')
        .update({ status: 'draft', updated_at: new Date().toISOString() })
        .in('id', stuckStories.map(s => s.id));
      
      // Re-queue them — idempotent: 23505 means an active job already exists
      for (const story of stuckStories) {
        const payload: any = { status: 'pending', created_at: new Date().toISOString() };
        if (story.article_id) payload.article_id = story.article_id;
        else if (story.topic_article_id) payload.topic_article_id = story.topic_article_id;
        else continue;
        const { error: reqErr } = await supabase.from('content_generation_queue').insert(payload);
        if (reqErr && (reqErr as any).code !== '23505') {
          console.warn('⚠️ Re-queue insert failed (non-dup):', reqErr);
        }
      }
      
      console.log(`✅ Recovered ${stuckStories.length} stuck stories and requeued them`);
    }
  } catch (error) {
    console.error('Error in auto-recovery (non-fatal):', error);
    // Don't throw - this is passive recovery, shouldn't break main flow
  }

  // Enhanced Prompt System Builder
  async function buildPromptSystem(supabase: any, tone: string, expertise: string, slideType: string) {
    const safe = (v: string) => (/^[a-z_]+$/.test(v) ? v : 'none');
    tone = safe(tone); expertise = safe(expertise); slideType = safe(slideType);
    const { data: templates, error } = await supabase
      .from('prompt_templates')
      .select('*')
      .eq('is_active', true)
      .or(`tone_type.eq.${tone},tone_type.is.null`)
      .or(`audience_expertise.eq.${expertise},audience_expertise.is.null`)
      .or(`slide_type.eq.${slideType},slide_type.is.null`)
      .order('category', { ascending: true });

    if (error) {
      console.error('Error fetching prompt templates:', error);
      return null;
    }

    const systemPrompts = templates?.filter((t: any) => t.category === 'system') || [];
    const contentPrompts = templates?.filter((t: any) => t.category === 'content') || [];

    return {
      systemPrompts,
      contentPrompts,
      tone,
      expertise,
      slideType
    };
  }

  // Fetch recent similar stories to provide context and enforce fresh angles
  async function fetchRecentSimilarStories(
    supabase: any,
    topicId: string,
    newArticleTitle: string,
    newArticleBody: string,
    daysBack: number = 7
  ): Promise<{ context: string | null; isDuplicate: boolean }> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysBack);
      
      // Fetch recent stories scoped to the SAME topic via topic_articles join
      const { data: recentStories } = await supabase
        .from('stories')
        .select(`
          title,
          created_at,
          slides!inner(content, slide_number),
          topic_article:topic_articles!inner(topic_id)
        `)
        .eq('topic_articles.topic_id', topicId)
        .gte('created_at', cutoffDate.toISOString())
        // Live, queued and waiting stories all count: two sources reporting the same
        // news minutes apart must not both be written as new stories.
        .in('status', ['draft', 'ready', 'published'])
        .order('created_at', { ascending: false })
        .limit(15);
        
      if (!recentStories?.length) return { context: null, isDuplicate: false };
      
      // Extract key terms from new article
      const stopWords = new Set(['about', 'their', 'which', 'would', 'there', 'being', 'after', 'before', 'under', 'these', 'those', 'could', 'should', 'while', 'other', 'every', 'where', 'still', 'since']);
      const newText = `${newArticleTitle} ${newArticleBody}`.toLowerCase();
      const newWords = new Set(
        newText.split(/\s+/)
          .filter(w => w.length > 4)
          .filter(w => !stopWords.has(w))
      );
      
      // Find stories with significant word overlap, using two tiers
      const similarStories = recentStories
        .map((story: any) => {
          // Include ALL slide content, not just first slide
          const allSlideContent = (story.slides || [])
            .sort((a: any, b: any) => (a.slide_number || 0) - (b.slide_number || 0))
            .map((s: any) => s.content || '')
            .join(' ');
          const storyText = `${story.title} ${allSlideContent}`.toLowerCase();
          const storyWords = new Set(storyText.split(/\s+/).filter((w: string) => w.length > 4));
          
          const overlap = [...newWords].filter(w => storyWords.has(w)).length;
          const similarity = newWords.size > 0 ? overlap / Math.min(newWords.size, storyWords.size) : 0;
          
          return { story, similarity, allSlideContent };
        })
        .filter(({ similarity }) => similarity > 0.4)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 5);
        
      if (similarStories.length === 0) return { context: null, isDuplicate: false };

      // Check if any story is very similar (likely duplicate)
      const verySimiiar = similarStories.filter(s => s.similarity >= 0.6);
      const isDuplicate = verySimiiar.length > 0;
      
      // Build recent_angles_used list
      const recentAngles = similarStories.map(({ story }) => {
        const headline = story.slides?.find((s: any) => s.slide_number === 1)?.content || story.title;
        return headline;
      });
      
      const contextLines = similarStories.map(({ story, similarity, allSlideContent }) => {
        const date = new Date(story.created_at).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
        const headline = story.slides?.find((s: any) => s.slide_number === 1)?.content || story.title;
        const tier = similarity >= 0.6 ? '🔴 VERY SIMILAR' : '🟡 SIMILAR';
        // Include up to 200 chars of slide content for context
        const slidePreview = allSlideContent.substring(0, 200);
        return `  ${tier} (${Math.round(similarity * 100)}% match)
  • "${story.title}" (${date})
    Headline used: "${headline}"
    Content preview: "${slidePreview}..."`;
      });
      
      let context = `
RECENT COVERAGE CONTEXT:
We recently published ${similarStories.length} ${similarStories.length === 1 ? 'story' : 'stories'} about this topic:
${contextLines.join('\n\n')}

RECENT ANGLES ALREADY USED (you MUST avoid these):
${recentAngles.map((a, i) => `  ${i + 1}. "${a}"`).join('\n')}
`;

      if (verySimiiar.length > 0) {
        context += `
⚠️ VERY SIMILAR STORY DETECTED (${Math.round(verySimiiar[0].similarity * 100)}% match):
"${verySimiiar[0].story.title}"

You MUST find a COMPLETELY DIFFERENT angle. The audience has already seen this exact topic covered.
Focus on ONE of these fresh perspectives:
- CONSEQUENCES: What happened as a result?
- REACTIONS: Who responded and what did they say?
- DIFFERENT STAKEHOLDERS: Who else is affected?
- TIMELINE PROGRESSION: What's changed since the previous coverage?
- BROADER CONTEXT: How does this fit into a bigger trend?
- DATA/STATISTICS: What numbers tell a new story?
- HUMAN INTEREST: Who is personally affected and how?
`;
      }

      context += `
ANTI-REPETITION RULES:
- If recent coverage context is provided, you MUST NOT repeat the same headline angle
- Each story must offer the reader something NEW they haven't seen
- Acceptable fresh angles: new developments, reactions, consequences, different stakeholders, broader context, human interest, data/statistics focus
- If you cannot find a genuinely new angle, say so in the first slide rather than rehashing
`;
      
      return { context: context.trim(), isDuplicate };
    } catch (error) {
      console.error('Error fetching recent stories:', error);
      return { context: null, isDuplicate: false };
    }
  }

  // Pull a few recently published stories from this feed to anchor the house voice.
  // These are style references only — never a source of facts.
  async function fetchStyleAnchors(supabase: any, topicId: string): Promise<string> {
    try {
      const { data } = await supabase
        .from('stories')
        .select(`
          title,
          created_at,
          slides!inner(content, slide_number),
          topic_article:topic_articles!inner(topic_id)
        `)
        .eq('topic_articles.topic_id', topicId)
        .eq('is_published', true)
        .order('created_at', { ascending: false })
        .limit(3);

      if (!data?.length) return '';

      const samples = data
        .map((story: any) => {
          const slides = (story.slides || [])
            .sort((a: any, b: any) => (a.slide_number || 0) - (b.slide_number || 0))
            .slice(0, 3)
            .map((s: any) => (s.content || '').trim())
            .filter(Boolean);
          return slides.length ? slides.join('\n') : '';
        })
        .filter(Boolean)
        .slice(0, 3);

      if (!samples.length) return '';

      return `HOUSE VOICE SAMPLES (published on this feed — match their RHYTHM and REGISTER only, never their subject matter or facts):
${samples.map((s: string, i: number) => `--- sample ${i + 1} ---\n${s}`).join('\n')}`;
    } catch (error) {
      console.error('Error fetching style anchors (non-fatal):', error);
      return '';
    }
  }

  // Generate slides using DeepSeek
  async function generateSlidesWithDeepSeek(
    article: Article, 
    apiKey: string, 
    tone: string,
    writingStyle: string,
    expertise: string, 
    slideType: string,
    slideCount: number,
    publicationName: string,
    templateGuidance?: string,
    supabase?: any,
    houseStyleGuidance?: string,
    placeRule = '',
    placeEditRule = '',
    bodyWordLimit = 40
  ): Promise<SlideContent[]> {
    try {
      // Fetch recent similar stories for context
      let storyHistoryContext = '';
      if (supabase && article.topic_id) {
        const result = await fetchRecentSimilarStories(
          supabase,
          article.topic_id,
          article.title,
          article.body
        );
        if (result.context) {
          storyHistoryContext = `\n${result.context}\n`;
          console.log('📚 Injecting story history context - found similar recent coverage');
        }
      }

      // Voice anchors from this feed's own published stories
      let styleAnchors = '';
      if (supabase && article.topic_id) {
        styleAnchors = await fetchStyleAnchors(supabase, article.topic_id);
        if (styleAnchors) console.log('🎙️ Injecting house voice samples from recent published stories');
      }

      const prompt = `Create engaging web feed carousel slides for this ${slideType} story.

${storyHistoryContext}

${HUMAN_VOICE_RULES}

${houseStyleGuidance || ''}

${styleAnchors}

ARTICLE DETAILS:
Title: ${article.title}
Content: ${article.body}
Publication: ${publicationName}
Author: ${article.author || 'Staff Reporter'}

REQUIREMENTS:
- Tone guidance: ${getGuidance(toneGuidance, tone, `Maintain a consistent ${tone} tone.`)}
- Writing style: ${getGuidance(writingStyleGuidance, writingStyle, `Match the ${writingStyle} style.`)}
- Audience expertise: ${getGuidance(expertiseGuidance, expertise, `Write for a ${expertise} reader.`)}
- Create exactly ${slideCount} slides (${slideType}: including one headline)
- CRITICAL WORD LIMITS: Slide 1 (headline) MUST be 5-8 words ideal, 10 words maximum, all other slides MUST be maximum ${bodyWordLimit} words each. This is non-negotiable.
- Summarise the key points, not the whole article. Do not pad to fill slides or reproduce the source sentence by sentence. Leave detailed reporting for the source.
- Include visual prompts for each slide
- Make it shareable and engaging for web readers
- Include alt text for accessibility
- NEVER name the publication, website, domain or author in any slide. Attribution is added automatically from the real article URL, so writing it yourself risks mis-crediting. Do not write "Source: ...", "Read more at <site>", "By <name>", or any publication name.
- End the final slide on a fact from the story. No calls to action, questions to the reader, or invitations to share, discuss or read more. The only exception: for a police, public-safety or missing-person appeal, the final slide may ask readers to share the appeal.
- Avoid social media specific language like "tag", "follow", or platform-specific terms

${templateGuidance ? `TEMPLATE DIRECTIVES:\n${templateGuidance}` : ''}

${tone === 'satirical' ? `SATIRICAL TONE DIRECTIVES:
CRITICAL: British satirical humor is subtle, intelligent, and observational—NOT mean-spirited or forced.

HUMOR TECHNIQUES TO USE:
• Understatement: "The minister was somewhat surprised to learn the project was £2 billion over budget"
• Absurdist observation: "Council debates whether the pothole should be officially classified as a 'water feature'"
• Institutional mockery: "Following a three-hour meeting, the committee successfully agreed on a date for the next meeting"
• Clever wordplay: "The consultation process has been described as 'thorough' by everyone involved in not being consulted"
• Ironic contrast: "The traffic reduction scheme will only require demolishing 47 homes and adding 6 new lanes"
• Euphemistic critique: "The policy has been characterized as 'brave' by those familiar with Yes Minister"

BRITISH CULTURAL REFERENCES (use sparingly):
• Parliamentary language: "U-turns", "kicking it into the long grass", "robust discussions"
• Class observations: "concerned residents", "stakeholders" (with gentle mockery)
• British understatement: "not entirely successful", "somewhat problematic"
• Literary/TV references: Kafka-esque bureaucracy, Yes Minister-style obfuscation
• Comedic style references: Richard Ayoade's deadpan absurdist observations, Bob Mortimer's surreal mundane humor

STRICT BOUNDARIES:
✅ DO: Mock bureaucracy, political double-speak, institutional incompetence, corporate jargon, NIMBYism
✅ DO: Use irony to expose hypocrisy or absurdity in official statements
✅ DO: Employ witty headlines that make readers smile while informing them
❌ DON'T: Mock individual victims, tragic events, disabilities, or vulnerable groups
❌ DON'T: Use cruel sarcasm or mean-spirited humor
❌ DON'T: Force humor—if a story is genuinely tragic, maintain respect
❌ DON'T: Use American-style obvious sarcasm or over-the-top exaggeration
❌ DON'T: Sacrifice factual accuracy for a joke

SLIDE 1 (HEADLINE) FOR SATIRICAL TONE:
• Lead with witty observation that captures the absurdity: "Council Achieves Impossible: Makes Parking Even More Confusing"
• Use understatement: "Local Development 'Only Slightly' Violates Planning Rules"
• Employ ironic framing: "Budget Cut to Services Hailed as 'Investment in Efficiency'"
• MUST still deliver factual headline—the humor comes from presentation, not fabrication

EXAMPLE TRANSFORMATIONS:
Standard: "Council approves controversial housing development"
Satirical: "Council narrowly avoids making popular decision about housing plan"

Standard: "Traffic scheme delayed due to budget concerns"  
Satirical: "Traffic scheme takes scenic route around pesky budget reality"

Standard: "Mayor defends decision at heated public meeting"
Satirical: "Mayor describes 'robust' public meeting, others describe 'angry mob'"

QUALITY CHECKS:
• Would this make someone smile without being cruel? ✅
• Does the humor expose real absurdity rather than invent it? ✅
• Is the factual information still clearly communicated? ✅
• Would Private Eye or The Day Today publish this? ✅
` : ''}

${tone === 'rhyming_couplet' ? `RHYMING COUPLET TONE DIRECTIVES:
CRITICAL: Every slide MUST be written as a rhyming couplet—exactly two lines where the final words rhyme.

FORMAT REQUIREMENTS:
• Each slide = exactly 2 lines (the heroic couplet)
• Use iambic pentameter where natural (10 syllables, da-DUM rhythm)
• Lines should be roughly equal length for rhythm
• End-rhyme is mandatory (moon/soon, town/down, say/day)
• Near-rhymes acceptable when perfect rhymes are impossible

CLASSIC STYLE INSPIRATIONS:
• Shakespeare's closing couplets: "The play is done, the curtain drops, / Slow falling to the prompter's bell"
• Alexander Pope's satirical heroic couplets: "To err is human, to forgive divine"
• John Dryden's polished wit and political commentary
• Hilaire Belloc's cautionary wit: "The chief defect of Henry King / Was chewing little bits of string"
• Ogden Nash's playful brevity: "Candy is dandy / But liquor is quicker"
• The Augustan tradition of using verse for social commentary

EXAMPLE TRANSFORMATIONS:
Standard: "Council approves new housing development despite local opposition"
Couplet: "The council gave its blessing to a hundred homes today,
While residents who live nearby had quite a lot to say."

Standard: "Road works will cause traffic delays for three weeks"
Couplet: "The roadworks start on Monday, lasting twenty days or more,
So leave an hour early or you'll be stuck, that's for sure."

Standard: "Mayor announces new community centre opening"
Couplet: "The mayor cut the ribbon on the new community hall,
Where locals soon can gather, young and old and one and all."

HEADLINE SLIDE (Slide 1):
• Lead with the punchiest, most memorable couplet
• Capture the essence of the story in two rhyming lines
• Example: "The budget's short, the tempers hot, the councillors all frown,
As cuts are made to services across this seaside town."

STRICT BOUNDARIES:
✅ DO: Prioritize clarity of information within the verse form
✅ DO: Use humor that arises naturally from the rhyme constraints
✅ DO: Maintain factual accuracy—the verse is the vehicle, not the destination
❌ DON'T: Force awkward rhymes that obscure meaning
❌ DON'T: Sacrifice essential facts for a rhyme
❌ DON'T: Use tragic or sensitive stories for this tone (auto-fallback to conversational)
❌ DON'T: Write more than 2 lines per slide

QUALITY CHECKS:
• Does each slide have exactly 2 rhyming lines? ✅
• Is the news information clearly communicated? ✅
• Does the rhyme feel natural, not forced? ✅
• Would this bring a smile while informing? ✅
` : ''}

FACT vs OPINION HANDLING:
- FACTUAL STATEMENTS: Present verifiable actions, events, dates, locations without attribution (e.g., "Planning meeting scheduled for Tuesday")
- OPINIONS/CLAIMS: ALWAYS attribute to speaker using "says", "claims", "according to" (e.g., "Councillor Smith says it will boost tourism")
- PARAPHRASED OPINIONS: Use attribution without quotes (e.g., "The mayor claims the policy will reduce traffic")
- DIRECT QUOTES: Use attribution with quotation marks (e.g., 'Mayor calls it "a game-changer for residents"')
- NEVER present subjective claims, predictions, or opinions as if they are established facts

ACCURACY SAFEGUARDS:
- Only use information that appears in the ARTICLE DETAILS section—never invent facts, figures, quotes, or outcomes.
- If the source text lacks a required detail, state "Not specified in source" instead of speculating.
- Flag any contradictions or uncertainties explicitly rather than smoothing them over.

ATTRIBUTION REQUIREMENTS:
- Any statement involving judgment, evaluation, or prediction MUST be attributed
- Use specific titles and names when available (e.g., "Councillor Sarah Brown says" not "officials say")
- Avoid presenting causation claims as facts unless explicitly proven in the article
- When uncertain if something is fact or opinion, err on the side of attribution

SLIDE 1 REQUIREMENTS (FIRST SLIDE ONLY - THE HEADLINE):
- Extract the single most compelling TRUE fact/angle from the article content
- IDEAL: 5-8 words, MAXIMUM: 10 words. Count them. (Only the rhyming-couplet tone is exempt.)
- Write it as a crisp news headline, not a conversational sentence: active voice, present tense, a concrete subject and a strong verb. Cut articles, "has been", "is set to" and filler.
  ✅ "Tree crushes car in church car park" (7 words)
  ❌ "A large tree has crushed a car in an Eastbourne church car park" (13 words)
${placeRule ? `${placeRule}
` : ''}- Focus on what makes this genuinely matter to local readers
- Use the strongest claim that the article content fully supports
- Prioritize: local impact > surprising facts > genuine consequences > human interest
- When formal: Lead with authoritative findings ("Council reveals...", "Data shows...")  
- When conversational: Lead with the people affected ("Residents face...", "Drivers lose...")
- NEVER oversell - the content must fully deliver on the hook's promise
- Test: "Does this accurately represent the most important aspect of this story?"

OUTPUT FORMAT (JSON):
{
  "slides": [
    {
      "slideNumber": 1,
      "content": "Extract most compelling TRUE local angle (crisp headline, IDEAL: 5-8 words, MAX: 10 words)",
      "visualPrompt": "Description for visual/image",
      "altText": "Accessibility description"
    }
  ]
}`;

      // DeepSeek Flash spends a large share of the budget on internal reasoning before
      // emitting JSON. Anything tighter than ~6k truncates (finish_reason=length) and
      // forces a costly escalation to Pro.
      const maxTokens = slideCount >= 12 ? 8000 : slideCount >= 8 ? 7000 : 6000;

      const systemPrompt = `You are a seasoned local reporter writing ${slideType} web feed carousels. Create ${tone} content using a ${writingStyle} structure that is appropriate for ${expertise} audiences. Maintain strict journalistic accuracy and never fabricate information. Write the way a person writes: concrete, specific, varied in rhythm, free of stock phrasing and marketing cadence. Focus on web-appropriate sharing language and avoid social media platform-specific terms. Always reply with a single valid JSON object and nothing else.${houseStyleGuidance ? `\n\n${houseStyleGuidance}` : ''}`;
      const chatMessages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt },
      ];

      // Some DeepSeek responses come back with an empty `content` (reasoning-only or
      // truncated). Read every field the API may put text in before giving up.
      const readContent = (data: any, label: string): string => {
        const choice = data?.choices?.[0];
        const msg = choice?.message ?? {};
        const text: string =
          (typeof msg.content === 'string' && msg.content.trim()) ||
          (Array.isArray(msg.content)
            ? msg.content.map((p: any) => p?.text ?? '').join('').trim()
            : '') ||
          (typeof msg.reasoning_content === 'string' ? msg.reasoning_content.trim() : '') ||
          '';
        console.log(
          `📝 [${label}] finish_reason=${choice?.finish_reason ?? 'unknown'} chars=${text.length} completion_tokens=${data?.usage?.completion_tokens ?? '?'}`
        );
        return text;
      };

      const callDeepSeek = async (model: string, label: string): Promise<string> => {
        const resp = await deepseekChatWithFallback(apiKey, {
          model,
          messages: chatMessages,
          // Looser sampling plus repetition penalties: the default settings made the
          // model reach for the same constructions story after story.
          temperature: 0.85,
          frequency_penalty: 0.4,
          presence_penalty: 0.3,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
        }, label, article.topic_id ?? null);
        if (!resp.ok) {
          const detail = (await resp.text().catch(() => '')).slice(0, 300);
          throw new Error(`DeepSeek API error: ${resp.status} ${detail}`);
        }
        return readContent(await resp.json(), label);
      };

      const callOpenAI = async (): Promise<string> => {
        if (!openaiApiKey) throw new Error('OPENAI_API_KEY not configured for slide fallback');
        const resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${openaiApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'gpt-5.4-mini',
            reasoning_effort: 'none',
            messages: chatMessages,
            frequency_penalty: 0.4,
            presence_penalty: 0.3,
            max_completion_tokens: maxTokens,
            response_format: { type: 'json_object' },
          }),
        });
        if (!resp.ok) {
          const detail = (await resp.text().catch(() => '')).slice(0, 300);
          throw new Error(`OpenAI slide fallback error: ${resp.status} ${detail}`);
        }
        return readContent(await resp.json(), 'slide-generation-openai');
      };

      // Non-throwing parser. Handles complete JSON, bare arrays, and truncated
      // responses (finish_reason=length) by salvaging whole slide objects.
      const tryExtractSlides = (raw: string): any[] => {
        if (!raw) return [];
        const unwrap = (value: any): any[] => {
          if (Array.isArray(value)) return value;
          if (value && Array.isArray(value.slides)) return value.slides;
          return [];
        };

        const objMatch = raw.match(/\{[\s\S]*\}/);
        if (objMatch) {
          try {
            const out = unwrap(JSON.parse(objMatch[0]));
            if (out.length) return out;
          } catch { /* fall through */ }
        }

        const arrMatch = raw.match(/\[[\s\S]*\]/);
        if (arrMatch) {
          try {
            const out = unwrap(JSON.parse(arrMatch[0]));
            if (out.length) return out;
          } catch { /* fall through */ }
        }

        // Salvage: pull each complete `{ ... }` slide object out of a truncated payload.
        const salvaged: any[] = [];
        let depth = 0;
        let start = -1;
        let inString = false;
        let escaped = false;
        for (let i = 0; i < raw.length; i++) {
          const ch = raw[i];
          if (inString) {
            if (escaped) escaped = false;
            else if (ch === '\\') escaped = true;
            else if (ch === '"') inString = false;
            continue;
          }
          if (ch === '"') { inString = true; continue; }
          if (ch === '{') { if (depth === 0) start = i; depth++; continue; }
          if (ch === '}') {
            depth--;
            if (depth === 0 && start >= 0) {
              const chunk = raw.slice(start, i + 1);
              start = -1;
              if (/"content"\s*:/.test(chunk)) {
                try {
                  const obj = JSON.parse(chunk);
                  if (obj && typeof obj === 'object' && !Array.isArray(obj) && obj.content) {
                    salvaged.push(obj);
                  }
                } catch { /* skip malformed chunk */ }
              }
            }
          }
        }
        if (salvaged.length) {
          console.warn(`🩹 Salvaged ${salvaged.length} slide(s) from a truncated response.`);
        }
        return salvaged;
      };

      // Try flash → OpenAI. The old "pro" hop is gone: DeepSeek now serves Pro
      // requests with the same V4.1 Flash model, so retrying it re-ran the same
      // model (and billed again) instead of escalating.
      let content = '';
      let parsedSlides: any[] = [];
      const attempts: Array<[string, () => Promise<string>]> = [
        ['deepseek-v4-flash', () => callDeepSeek('deepseek-v4-flash', 'slide-generation')],
        ['openai-gpt-5.4-mini', callOpenAI],
      ];
      let lastError: unknown = null;
      for (const [label, run] of attempts) {
        try {
          content = await run();
          parsedSlides = tryExtractSlides(content);
          if (parsedSlides.length) break;
          console.warn(`⚠️ ${label} returned no usable slide JSON — escalating.`);
          content = '';
        } catch (err) {
          lastError = err;
          console.warn(`⚠️ ${label} slide generation failed — escalating.`, err);
          content = '';
        }
      }
      if (!parsedSlides.length) {
        throw new Error(
          `All slide providers returned empty output${lastError ? `: ${String(lastError)}` : ''}`
        );
      }

      const extractSlides = (raw: string): any[] => {
        const out = tryExtractSlides(raw);
        if (!out.length) {
          console.error('Failed to extract slides from model response:', raw.slice(0, 800));
          throw new Error('Could not parse JSON from model response');
        }
        return out;
      };

      const normalizeSlides = (rawSlides: any[]): SlideContent[] =>
        (rawSlides || []).map((slide: any, index: number) => ({
          // Force sequential numbering to avoid duplicates/missing numbers from the model
          slideNumber: index + 1,
          content: slide.content || slide.text || `Generated slide ${index + 1}`,
          visualPrompt:
            slide.visualPrompt ||
            slide.visual ||
            slide.imagePrompt ||
            `Visual representation for "${article.title}" - slide ${index + 1}`,
          altText:
            slide.altText ||
            slide.alt ||
            slide.description ||
            `Slide ${index + 1}: ${(slide.content || '').substring(0, 50)}...`,
        }));

      let rawSlides = parsedSlides;
      let normalized = normalizeSlides(rawSlides);

      // Hard cap in case the model over-produces
      if (normalized.length > slideCount) {
        normalized = normalized.slice(0, slideCount);
      }

      // If under-produced, retry once with a stricter “fix the count” instruction
      if (normalized.length < slideCount) {
        console.warn(`⚠️ DeepSeek returned ${normalized.length}/${slideCount} slides; attempting repair...`);

        const repairPrompt = `You MUST return exactly ${slideCount} slides.

You previously returned only ${normalized.length} slides. Re-output the full carousel as valid JSON using this schema:
{
  "slides": [
    { "slideNumber": 1, "content": "...", "visualPrompt": "...", "altText": "..." }
  ]
}

Constraints:
- Exactly ${slideCount} slides.
- Slide 1: crisp headline, 5-8 words ideal, 10 words max.
- Slides 2-${slideCount}: max ${bodyWordLimit} words each.
- NEVER name the publication, domain or author in any slide (no "Source: ...", no "Read more at ...", no bylines).
- Do not invent facts; if missing, say "Not specified in source".

ARTICLE TITLE: ${article.title}
ARTICLE CONTENT: ${article.body}

Here is your partial prior output (use it as the starting point):
${JSON.stringify({ slides: normalized }, null, 2)}
`;

        const repairResp = await deepseekChatWithFallback(apiKey, {
          model: 'deepseek-v4-flash',
          messages: [
            { role: 'system', content: 'You are a precise JSON generator. Output valid JSON only.' },
            { role: 'user', content: repairPrompt }
          ],
          temperature: 0.3,
          max_tokens: slideCount >= 12 ? 3600 : slideCount >= 8 ? 2600 : 2000,
        }, 'slide-repair', article.topic_id ?? null);

        if (repairResp.ok) {
          const repairData = await repairResp.json();
          const repairContent = repairData.choices?.[0]?.message?.content || '';
          try {
            rawSlides = extractSlides(repairContent);
            normalized = normalizeSlides(rawSlides).slice(0, slideCount);
          } catch (e) {
            console.warn('⚠️ Repair attempt failed to parse, falling back to padding.', e);
          }
        } else {
          console.warn(`⚠️ Repair request failed: ${repairResp.status}`);
        }
      }

      // As a last resort, pad to the requested count (keeps the pipeline consistent)
      if (normalized.length < slideCount) {
        console.warn(`⚠️ Still short after repair (${normalized.length}/${slideCount}); padding safely.`);
        while (normalized.length < slideCount) {
          const n = normalized.length + 1;
          const isLast = n === slideCount;
          normalized.push({
            slideNumber: n,
            content: isLast
              ? 'Read the original article for full details.'
              : 'Not specified in source. Read the original article for full context.',
            visualPrompt: `Simple, neutral editorial illustration for "${article.title}" (slide ${n}).`,
            altText: `Slide ${n}: Additional context not specified in source.`,
          });
        }
      }

      // Clipped-slide guard: we don't enforce a word count, we only catch copy that
      // was cut off mid-thought (truncated JSON, token limit, salvage parser).
      const isClipped = (s: SlideContent, i: number): boolean => {
        const text = (s.content || '').trim();
        if (!text) return true;
        if (i > 0 && text.length < 40) return true;          // body slide with almost nothing on it
        if (/[,;:\-–—]$/.test(text)) return true;            // ends on a connector
        if (/(\.\.\.|…)$/.test(text)) return true;           // ends on an ellipsis
        if (i > 0 && !/[.!?"')\]]$/.test(text)) return true; // body slide with no sentence end
        return false;
      };

      const clippedIdx = normalized
        .map((s, i) => (isClipped(s, i) ? i + 1 : 0))
        .filter((n) => n > 0);

      if (clippedIdx.length) {
        console.warn(`✂️ Slide(s) ${clippedIdx.join(', ')} look clipped — requesting a rewrite of those slides.`);
        const fixPrompt = `Some slides in this carousel were cut off mid-sentence. Rewrite ONLY the listed slides so each one is a complete, self-contained thought that ends with proper punctuation.

Rewrite slides: ${clippedIdx.join(', ')}

Rules:
- Keep each body slide within ${bodyWordLimit} words. Do not pad or cut sentences mid-thought.
- Do not invent facts; if information is missing, say "Not specified in source".
- NEVER name the publication, domain or author (no "Source: ...", no "Read more at ...", no bylines).
- Return ALL ${slideCount} slides as valid JSON: { "slides": [ { "slideNumber": 1, "content": "...", "visualPrompt": "...", "altText": "..." } ] }

ARTICLE TITLE: ${article.title}
ARTICLE CONTENT: ${article.body}

CURRENT SLIDES:
${JSON.stringify({ slides: normalized }, null, 2)}
`;
        try {
          const fixResp = await deepseekChatWithFallback(apiKey, {
            model: 'deepseek-v4-flash',
            messages: [
              { role: 'system', content: 'You are a precise JSON generator. Output valid JSON only.' },
              { role: 'user', content: fixPrompt }
            ],
            temperature: 0.3,
            max_tokens: slideCount >= 12 ? 4000 : slideCount >= 8 ? 3000 : 2400,
          }, 'slide-clip-repair', article.topic_id ?? null);

          if (fixResp.ok) {
            const fixData = await fixResp.json();
            const fixed = normalizeSlides(tryExtractSlides(fixData.choices?.[0]?.message?.content || ''))
              .slice(0, slideCount);
            if (fixed.length === normalized.length) {
              // Only swap in slides that actually improved
              normalized = normalized.map((orig, i) =>
                isClipped(orig, i) && !isClipped(fixed[i], i) ? fixed[i] : orig
              );
            }
          } else {
            console.warn(`⚠️ Clip repair request failed: ${fixResp.status}`);
          }
        } catch (e) {
          console.warn('⚠️ Clip repair failed, keeping original slides.', e);
        }
      }

      // ── Humanising pass ───────────────────────────────────────────────────
      // A short second call that rewrites HOW things are said, never WHAT is said.
      // If the rewrite drops facts, invents new ones, or breaks the limits, we
      // silently keep the original draft.
      try {
        const sourceText = `${article.title} ${article.body || ''}`.toLowerCase();
        const wordCount = (t: string) => (t.trim().match(/\S+/g) || []).length;
        const factTokens = (t: string) =>
          (t.match(/(£\s?[\d,.]+|\d[\d,.]*%?|\b[A-Z][a-zA-Z'’-]+\b)/g) || [])
            .map((x) => x.trim())
            .filter((x) => x.length > 1);

        const originalTokens = new Set(
          normalized.flatMap((s) => factTokens(s.content || '')).map((t) => t.toLowerCase())
        );

        const humanisePrompt = `Rewrite the slides below so they read like a human reporter wrote them.

${HUMAN_VOICE_RULES}

${houseStyleGuidance || ''}

${styleAnchors}

HARD RULES:
- Facts, names, numbers, dates, places and quotes are FROZEN. Do not add, remove or alter a single one.
- Do not introduce any name, figure or place that is not already in the slides or the article below.
- Keep exactly ${normalized.length} slides, in the same order, covering the same points.
- Slide 1: crisp news headline, 5-8 words ideal, 10 words maximum. Other slides: ${bodyWordLimit} words maximum.
${placeEditRule ? `${placeEditRule}
` : ''}- Keep attribution rules: opinions and claims stay attributed to whoever said them.
- NEVER name the publication, website, domain or author.
- Keep the visualPrompt and altText fields; update altText only if the content changed meaningfully.
- If a slide already reads naturally, leave it exactly as it is.

ARTICLE (for fact checking only):
${(article.body || '').slice(0, 4000)}

CURRENT SLIDES:
${JSON.stringify({ slides: normalized }, null, 2)}

Return valid JSON only: { "slides": [ { "slideNumber": 1, "content": "...", "visualPrompt": "...", "altText": "..." } ] }`;

        const humaniseResp = await deepseekChatWithFallback(apiKey, {
          model: 'deepseek-v4-flash',
          messages: [
            { role: 'system', content: 'You are a ruthless copy editor. You improve phrasing only, never facts. Output valid JSON only.' },
            { role: 'user', content: humanisePrompt },
          ],
          temperature: 0.8,
          frequency_penalty: 0.3,
          max_tokens: slideCount >= 12 ? 4000 : slideCount >= 8 ? 3000 : 2400,
          response_format: { type: 'json_object' },
        }, 'slide-humanise', article.topic_id ?? null);

        if (humaniseResp.ok) {
          const humaniseData = await humaniseResp.json();
          const rewritten = normalizeSlides(
            tryExtractSlides(readContent(humaniseData, 'slide-humanise'))
          ).slice(0, slideCount);

          const sameShape = rewritten.length === normalized.length;
          const withinLimits = sameShape && rewritten.every((s, i) =>
            wordCount(s.content || '') <= (i === 0 ? (tone === 'rhyming_couplet' ? 30 : 10) : bodyWordLimit) && (s.content || '').trim().length > 0
          );
          const noNewFacts = sameShape && rewritten.every((s) =>
            factTokens(s.content || '').every((tok) => {
              const lower = tok.toLowerCase();
              return originalTokens.has(lower) || sourceText.includes(lower);
            })
          );
          const notClipped = sameShape && rewritten.every((s, i) => !isClipped(s, i));

          if (sameShape && withinLimits && noNewFacts && notClipped) {
            normalized = rewritten;
            console.log('✍️ Humanising pass applied.');
          } else {
            console.warn(
              `✍️ Humanising pass rejected (shape=${sameShape} limits=${withinLimits} facts=${noNewFacts} clipped=${!notClipped}) — keeping original draft.`
            );
          }
        } else {
          console.warn(`⚠️ Humanising pass request failed: ${humaniseResp.status}`);
        }
      } catch (e) {
        console.warn('⚠️ Humanising pass failed, keeping original draft.', e);
      }


      if (!withinStoryLength(normalized, slideCount, bodyWordLimit)) {
        const shorten = await deepseekChatWithFallback(apiKey, {
          model: 'deepseek-v4-flash',
          messages: [
            { role: 'system', content: 'You are a concise, accurate summary editor. Return valid JSON only. Never invent facts or cut a sentence mid-thought.' },
            { role: 'user', content: `Shorten this summary to exactly ${slideCount} slides including a headline. Each body slide must be at most ${bodyWordLimit} words. Keep the key points, not every detail. Keep names, dates, numbers and claims accurate to the source. Do not copy the original sentences. Keep visualPrompt and altText. Never name the publication or add reader prompts. Use the same JSON schema.\n${houseStyleGuidance || ''}\nSOURCE:\n${article.body}\nSUMMARY:\n${JSON.stringify({ slides: normalized })}` },
          ],
          max_tokens: slideCount >= 12 ? 4000 : 2400,
          temperature: 0.2,
          response_format: { type: 'json_object' },
        }, 'slide-length-repair', article.topic_id ?? null);
        if (shorten.ok) {
          const repaired = normalizeSlides(tryExtractSlides(readContent(await shorten.json(), 'slide-length-repair')));
          if (repaired.length === slideCount && withinStoryLength(repaired, slideCount, bodyWordLimit + STORY_LENGTH_TOLERANCE) && repaired.every((slide, i) => !isClipped(slide, i))) normalized = repaired;
        }
      }
      if (!withinStoryLength(normalized, slideCount, bodyWordLimit + STORY_LENGTH_TOLERANCE)) {
        throw new Error('The summary exceeded the chosen story length. Try again.');
      }

      return normalized.slice(0, slideCount).map((s: any) => ({
        ...s,
        content: stripGeneratedAttribution(s.content || ''),
      }));

      
    } catch (error) {
      console.error('Error generating slides with DeepSeek:', error);
      throw error;
    }
  }

  async function generatePostCopyWithDeepSeek(
    article: Article, 
    slides: SlideContent[], 
    apiKey: string, 
    publicationName: string
  ): Promise<{ caption: string; hashtags: string[] }> {
    const prompt = `Create engaging web content copy for this news carousel about: ${article.title}

SLIDES PREVIEW:
${slides.map((slide, i) => `Slide ${i + 1}: ${slide.content.substring(0, 100)}...`).join('\n')}

Create:
1. An engaging caption for web readers (max 2200 characters)
2. Relevant hashtags for web sharing (10-15 hashtags)

Make it engaging and shareable for ${publicationName} web readers.

${HUMAN_VOICE_RULES}
Avoid social media platform-specific terms.

Return in JSON format:
{
  "caption": "Your engaging caption here...",
  "hashtags": ["hashtag1", "hashtag2", "hashtag3"]
}`;

    try {
      const response = await deepseekChatWithFallback(apiKey, {
        model: 'deepseek-v4-flash',
        messages: [
          {
            role: 'system',
            content: 'You are a web content expert. Create engaging captions and hashtags appropriate for web feed sharing.'
          },
          { role: 'user', content: prompt }
        ],
        temperature: 0.7,
        max_tokens: 1000,
      }, 'post-copy', article.topic_id ?? null);

      if (!response.ok) {
        throw new Error(`DeepSeek API error: ${response.status}`);
      }

      const data = await response.json();
      const content = data.choices[0].message.content;
      
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return {
          caption: `Check out this story about ${article.title}`,
          hashtags: ['news', 'update', 'story']
        };
      }
      
      const result = JSON.parse(jsonMatch[0]);
      return {
        caption: result.caption || `Check out this story about ${article.title}`,
        hashtags: result.hashtags || ['news', 'update', 'story']
      };
      
    } catch (error) {
      console.error('Error generating post copy with DeepSeek:', error);
      return {
        caption: `Check out this story about ${article.title}`,
        hashtags: ['news', 'update', 'story']
      };
    }
  }

  try {
    const { 
      articleId, 
      topicArticleId,
      sharedContentId,
      slideType = 'feed',
      aiProvider = 'deepseek',
      tone: rawTone,
      writingStyle: rawWritingStyle,
      audienceExpertise: rawAudienceExpertise,
      generateIllustration = true
    } = await req.json();
    // Only known style values reach prompts and template filters; anything else falls back to feed defaults.
    const pick = (v: unknown, allowed: Record<string, string>) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(allowed, v) ? v : undefined);
    const tone = pick(rawTone, toneGuidance);
    const writingStyle = pick(rawWritingStyle, writingStyleGuidance);
    const audienceExpertise = pick(rawAudienceExpertise, expertiseGuidance);
    // Resolve each identifier in its actual table before any content is read.
    {
      const _deny = await requireWritingTargets(req, supabase, corsHeaders, { topicArticleId, articleId });
      if (_deny) return _deny;
    }
    if (topicArticleId) {
      const _svc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { data: _ta } = await _svc.from('topic_articles').select('topic_id').eq('id', topicArticleId).maybeSingle();
      const _agency = await agencyFeedState(_svc, _ta?.topic_id);
      if (_agency.agency && _agency.pause) {
        return new Response(JSON.stringify({ error: AGENCY_PAUSE_MESSAGES[_agency.pause] ?? 'Paused', paused: _agency.pause }), { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }
    
    // Log multi-tenant context
    const isMultiTenant = !!(topicArticleId || sharedContentId);
    console.log(`Processing ${isMultiTenant ? 'multi-tenant' : 'legacy'} article. ArticleId: ${articleId}, TopicArticleId: ${topicArticleId}, SharedContentId: ${sharedContentId}`);
    console.log(`AI provider: ${aiProvider}, tone: ${tone}, style: ${writingStyle}, expertise: ${audienceExpertise}`);

    // Get article data - prioritize shared content for multi-tenant
    let article: Article;
    let actualContentSource = 'legacy';
    let topicArticleResult: any = { data: null, error: null };
    
    if (isMultiTenant && sharedContentId) {
      console.log('🔄 Fetching content from shared_article_content (multi-tenant)');
      
      // Get shared content and topic article data
      const [sharedContentResult, _topicArticleResult] = await Promise.all([
        supabase
          .from('shared_article_content')
          .select('*')
          .eq('id', sharedContentId)
          .single(),
        topicArticleId ? supabase
          .from('topic_articles')
          .select('*, source:content_sources!topic_articles_source_id_fkey(source_name)')
          .eq('id', topicArticleId)
          .single() : { data: null, error: null }
      ]);
      topicArticleResult = _topicArticleResult;

      if (sharedContentResult.error || !sharedContentResult.data) {
        throw new Error(`Shared content not found: ${sharedContentId}`);
      }

      const sharedContent = sharedContentResult.data;
      const topicArticle = topicArticleResult.data;
      
      // Map shared content to Article interface
      article = {
        id: articleId || `bridge-${topicArticleId}`,
        title: sharedContent.title,
        body: sharedContent.body || '',
        author: sharedContent.author,
        published_at: sharedContent.published_at,
        source_url: sharedContent.url,
        image_url: sharedContent.image_url,
        image_credit: sharedContent.image_credit ?? null,
        canonical_url: sharedContent.canonical_url,
        word_count: sharedContent.word_count || 0,
        regional_relevance_score: topicArticle?.regional_relevance_score || 0,
        content_quality_score: topicArticle?.content_quality_score || 0,
        processing_status: topicArticle?.processing_status || 'new',
        import_metadata: topicArticle?.import_metadata || {},
        topic_id: topicArticle?.topic_id
      };
      actualContentSource = 'shared';
      console.log(`✅ Using shared content: ${article.title} (${article.word_count} words)`);
    } else {
      console.log('🔄 Fetching content from articles table (legacy)');
      const { data: legacyArticle, error: articleError } = await supabase
        .from('articles')
        .select('*')
        .eq('id', articleId)
        .single();

      if (articleError || !legacyArticle) {
        throw new Error(`Legacy article not found: ${articleId}`);
      }

      article = legacyArticle;
      actualContentSource = 'legacy';
      console.log(`✅ Using legacy article: ${article.title} (${article.word_count} words)`);
    }

    // Get topic details for audience expertise, default tone, and drip feed settings
    let feedStoryLength = 'standard';
    let adaptiveLimits = { minCards: 2, maxCards: 5 };
    let topicExpertise = audienceExpertise || 'intermediate';
    let effectiveTone = tone || 'conversational';
    let effectiveWritingStyle = writingStyle || 'journalistic';
    let dripFeedEnabled = false;
    let autoSimplifyEnabled = false; // Controls whether stories skip editorial review
    let houseStyleGuidance = '';
    let usePublisherPhotos = true; // owner switch: false = never use the publisher's photo as cover
    let brandSafePictures = false; // brand/character/fandom feed: keep the source's own picture
    let placeRule = ''; // local feeds: leave the feed's own town out of headlines, name other places
    let placeEditRule = '';
    
    if (article.topic_id) {
      const { data: topicData } = await supabase
        .from('topics')
        .select('story_length, story_adaptive_min_cards, story_adaptive_max_cards, audience_expertise, default_tone, default_writing_style, drip_feed_enabled, auto_simplify_enabled, house_style_notes, house_style_examples, family_safe, brand_safe_pictures, topic_type, region, use_publisher_photos')
        .eq('id', article.topic_id)
        .maybeSingle();

      // Family-safe (owner's choice): never write adult, violent or gambling stories.
      if (FEATURES.familySafe && (topicData as any)?.family_safe) {
        const verdict = familySafeVerdict(article.title, article.body);
        if (!verdict.safe) {
          const reason = familySafeReason(verdict);
          console.log(`🛡️ ${reason} — not writing "${article.title}"`);
          if (topicArticleId) {
            await supabase.from('topic_articles').update({ processing_status: 'discarded' }).eq('id', topicArticleId);
          }
          if (article.source_url) {
            await supabase.from('discarded_articles').upsert({
              topic_id: article.topic_id,
              url: article.source_url,
              normalized_url: String(article.source_url).toLowerCase().trim(),
              title: article.title,
              discarded_reason: reason,
              discarded_by: 'family-safe',
            }, { onConflict: 'topic_id,normalized_url', ignoreDuplicates: true });
          }
          return new Response(
            JSON.stringify({ success: false, skipped: true, reason: 'family_safe', message: reason }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }
      
      if (topicData) {
        feedStoryLength = topicData.story_length ?? 'standard';
        adaptiveLimits = { minCards: topicData.story_adaptive_min_cards ?? 2, maxCards: topicData.story_adaptive_max_cards ?? 5 };
        topicExpertise = audienceExpertise ?? topicData.audience_expertise ?? 'intermediate';
        effectiveTone = tone ?? topicData.default_tone ?? 'conversational';
        effectiveWritingStyle = writingStyle ?? topicData.default_writing_style ?? 'journalistic';
        dripFeedEnabled = topicData.drip_feed_enabled || false;
        autoSimplifyEnabled = topicData.auto_simplify_enabled || false;
        brandSafePictures = (topicData as any).brand_safe_pictures === true;
        usePublisherPhotos = (topicData as any).use_publisher_photos !== false;
        placeRule = headlinePlaceRule((topicData as any).topic_type, (topicData as any).region);
        placeEditRule = headlinePlaceEditRule((topicData as any).topic_type, (topicData as any).region);

        const notes = (topicData.house_style_notes || '').trim();
        const examples = (topicData.house_style_examples || '').trim();
        if (notes || examples) {
          houseStyleGuidance = [
            'HOUSE STYLE FOR THIS FEED (the editor\'s own instructions — follow them over any generic guidance, but never over factual accuracy):',
            notes ? notes.slice(0, 2000) : '',
            examples
              ? `EXAMPLE SENTENCES THE EDITOR LIKES (match their rhythm and register, not their subject):\n${examples.slice(0, 2000)}`
              : '',
          ].filter(Boolean).join('\n\n');
          console.log('🏷️ House style applied for this feed');
        }

        console.log(`Content settings: expertise=${topicExpertise}${audienceExpertise ? ' (override)' : ' (topic default)'}, tone=${effectiveTone}${tone ? ' (override)' : ' (topic default)'}, style=${effectiveWritingStyle}${writingStyle ? ' (override)' : ' (topic default)'}, dripFeed=${dripFeedEnabled}, autoSimplify=${autoSimplifyEnabled}, houseStyle=${houseStyleGuidance ? 'yes' : 'no'}`);
      }
    }

    const isSnippet = article.word_count > 0 && article.word_count < 150;
    const lengthRules = storyLengthRules(feedStoryLength, slideType, isSnippet, { wordCount: article.word_count, relevance: article.regional_relevance_score, quality: article.content_quality_score }, adaptiveLimits);

    // Build enhanced prompt system
    const promptSystem = await buildPromptSystem(supabase, effectiveTone, topicExpertise, lengthRules.slideType);
    const templateGuidance = [
      ...(promptSystem?.systemPrompts || []).map((prompt: PromptTemplate) => prompt.prompt_content?.trim()).filter(Boolean),
      ...(promptSystem?.contentPrompts || []).map((prompt: PromptTemplate) => prompt.prompt_content?.trim()).filter(Boolean)
    ].join('\n\n');
    
    console.log(`Built prompt system with ${promptSystem?.systemPrompts?.length || 0} system prompts and ${promptSystem?.contentPrompts?.length || 0} content prompts`);
    
    // Determine publication name (actual source) and topic name (feed name)
    let publicationName = 'News Update';
    let topicName = 'News Update';
    
    // First, try to get the actual source publication name from the topic_article's source
    if (isMultiTenant && topicArticleId) {
      const topicArticle = topicArticleResult?.data;
      if (topicArticle?.source?.source_name) {
        publicationName = topicArticle.source.source_name;
        console.log(`📰 Source publication resolved: ${publicationName}`);
      }
    } else if (!isMultiTenant && article.source_id) {
      // Legacy path: fetch source name from content_sources
      const { data: sourceData } = await supabase
        .from('content_sources')
        .select('source_name')
        .eq('id', article.source_id)
        .maybeSingle();
      if (sourceData?.source_name) {
        publicationName = sourceData.source_name;
        console.log(`📰 Legacy source publication resolved: ${publicationName}`);
      }
    }
    
    // Also get topic name for context (but NOT as the source attribution)
    if (article.topic_id) {
      const { data: topicData } = await supabase
        .from('topics')
        .select('name')
        .eq('id', article.topic_id)
        .maybeSingle();
      
      if (topicData?.name) {
        topicName = topicData.name;
        // Only fall back to topic name if no source was found
        if (publicationName === 'News Update') {
          publicationName = topicData.name;
          console.log(`⚠️ No source found, falling back to topic name: ${publicationName}`);
        }
      }
    }
    
    console.log(`Attribution: publication="${publicationName}", topic="${topicName}"`);

    const finalSlideType = lengthRules.slideType;
    const targetSlideCount = lengthRules.slides;

    // Safety filter for satirical tone only - rhyming_couplet can handle most topics
    // Only block satirical/humorous tones for truly tragic content
    if (effectiveTone === 'satirical') {
      const tragicKeywords = [
        'death', 'died', 'killed', 'murder', 'victim', 
        'abuse', 'assault', 'tragedy', 'funeral'
      ];
      
      const contentLower = `${article.title} ${article.body}`.toLowerCase();
      const hasTragicContent = tragicKeywords.some(
        keyword => contentLower.includes(keyword)
      );
      
      if (hasTragicContent) {
        console.log(`⚠️ ${effectiveTone} tone inappropriate for tragic content, falling back to conversational`);
        effectiveTone = 'conversational';
      }
    }
    // Note: rhyming_couplet is allowed for all content - it can be serious or light
    
    // Generate slides with DeepSeek only
    let slides: SlideContent[];
    const actualProvider = 'deepseek';

    const headlineOnly = article.import_metadata?.source_headline_only === true;
    if (headlineOnly) {
      slides = headlineSlides(String(article.import_metadata.source_headline || article.title));
    } else try {
      if (!deepseekApiKey && !Deno.env.get('LOVABLE_API_KEY')) {
        throw new Error('No AI provider configured (LOVABLE_API_KEY or DEEPSEEK_API_KEY)');
      }
      
      console.log('🤖 Using DeepSeek for slide generation...', {
        finalSlideType,
        targetSlideCount,
        effectiveTone,
        effectiveWritingStyle,
        topicExpertise
      });

      slides = await generateSlidesWithDeepSeek(
        article,
        deepseekApiKey,
        effectiveTone,
        effectiveWritingStyle,
        topicExpertise,
        finalSlideType,
        targetSlideCount,
        publicationName,
        templateGuidance,
        supabase,
        houseStyleGuidance,
        placeRule,
        placeEditRule,
        lengthRules.bodyWords
      );

      console.log(`✅ Generated ${slides.length}/${targetSlideCount} slides successfully from ${actualContentSource} source${isSnippet ? ' (snippet)' : ''}`);
    } catch (error) {
      console.error('❌ Error during slide generation:', error);
      
      // For very short content, provide specific error handling
      if (isSnippet && article.body && article.body.length < 50) {
        throw new Error(`Content too short for generation: ${article.body.length} characters. Please expand the content or try manual editing.`);
      }
      
      throw error;
    }

    // Generate post copy with DeepSeek
    let postCopy: { caption: string; hashtags: string[] };
    
    if (headlineOnly) {
      postCopy = { caption: article.title, hashtags: [] };
    } else try {
      if (!deepseekApiKey && !Deno.env.get('LOVABLE_API_KEY')) {
        throw new Error('No AI provider configured (LOVABLE_API_KEY or DEEPSEEK_API_KEY)');
      }
      
      console.log('📱 Generating post copy with DeepSeek...');
      postCopy = await generatePostCopyWithDeepSeek(article, slides, deepseekApiKey, publicationName);
      console.log(`✅ Generated post copy: ${postCopy.caption.length} characters, ${postCopy.hashtags.length} hashtags`);
    } catch (error) {
      console.error('❌ Error generating post copy:', error);
      postCopy = {
        caption: `Check out this story about ${article.title}`,
        hashtags: ['news', 'update', 'story']
      };
    }

    // Store or update the story idempotently with multi-tenant support
    let storyId: string | null = null;
    // Status the story was saved with; paid pictures wait until it's actually live.
    let savedStatus = '';
    let savedPublished = false;

    // Try to find existing story for this article (check both article_id and topic_article_id)
    let existingStory: any = null;
    
    if (isMultiTenant && topicArticleId) {
      // Multi-tenant: check by topic_article_id first
      const { data: multiTenantStory, error: mtError } = await supabase
        .from('stories')
        .select('id,status,article_id,cover_illustration_url')
        .eq('topic_article_id', topicArticleId)
        .maybeSingle();
      
      if (mtError) {
        console.warn('⚠️ Error checking existing multi-tenant story:', mtError);
      } else if (multiTenantStory) {
        existingStory = multiTenantStory;
        console.log(`🔍 Found existing multi-tenant story ${multiTenantStory.id}`);
      }
    }
    
    // If no multi-tenant story found and we have articleId, check legacy
    if (!existingStory && articleId) {
      const { data: legacyStory, error: legacyError } = await supabase
        .from('stories')
        .select('id,status,topic_article_id,cover_illustration_url')
        .eq('article_id', articleId)
        .maybeSingle();
      
      if (legacyError) {
        console.warn('⚠️ Error checking existing legacy story:', legacyError);
      } else if (legacyStory) {
        existingStory = legacyStory;
        console.log(`🔍 Found existing legacy story ${legacyStory.id}`);
      }
    }

    if (existingStory?.id) {
      const deny = await requireFeedCaller(req, supabase, corsHeaders, { storyId: existingStory.id });
      if (deny) return deny;
      storyId = existingStory.id;
      
      // Determine story status based on auto_simplify and drip feed settings
      // If auto_simplify is OFF, stories go to 'draft' for editorial review
      // If auto_simplify is ON: drip_feed ON = 'ready', drip_feed OFF = 'published'
      let storyStatus: string;
      let isPublished: boolean;
      
      if (!autoSimplifyEnabled) {
        // Editorial review required - story goes to 'draft' (arrivals)
        storyStatus = 'draft';
        isPublished = false;
        console.log(`📝 Auto-simplify disabled - story will go to 'draft' for editorial review`);
      } else if (dripFeedEnabled) {
        // Auto-simplify ON + drip feed ON = 'ready' for scheduling
        storyStatus = 'ready';
        isPublished = false;
        console.log(`💧 Drip feed enabled - setting story to 'ready' status for scheduling`);
      } else {
        // Auto-simplify ON + drip feed OFF = immediate publish
        storyStatus = 'published';
        isPublished = true;
        console.log(`🚀 Auto-simplify enabled, no drip feed - story will be published immediately`);
      }
      savedStatus = storyStatus;
      savedPublished = isPublished;
      
      // Update story with multi-tenant linkage
      const updateData: any = { 
        title: article.title,
        status: storyStatus,
        is_published: isPublished,
        tone: effectiveTone,
        writing_style: effectiveWritingStyle,
        audience_expertise: topicExpertise,
        slide_type: finalSlideType,
        quality_score: article.content_quality_score,
        // Remember the owner's "make picture" choice for when the story goes live.
        skip_auto_illustration: generateIllustration === false,
        updated_at: new Date().toISOString()
      };
      
      // Preserve article image for social sharing if story doesn't have one
      if (usePublisherPhotos && article.image_url && !existingStory.cover_illustration_url) {
        updateData.cover_illustration_url = article.image_url;
        updateData.cover_photo_credit = article.image_credit || null;
      }
      
      // Set multi-tenant fields if this is a multi-tenant context
      if (isMultiTenant) {
        if (topicArticleId && !existingStory.topic_article_id) {
          updateData.topic_article_id = topicArticleId;
          console.log(`🔗 Linking existing story to topic_article_id: ${topicArticleId}`);
        }
        if (sharedContentId) {
          updateData.shared_content_id = sharedContentId;
          console.log(`🔗 Linking existing story to shared_content_id: ${sharedContentId}`);
        }
      }
      
      const { error: updateStoryError } = await supabase
        .from('stories')
        .update(updateData)
        .eq('id', storyId);
        
      if (updateStoryError) {
        console.warn('⚠️ Failed to update existing story metadata:', updateStoryError);
      } else {
        console.log(`📝 Updated existing story ${storyId} with multi-tenant linkage`);
      }
    } else {
      // Determine story status based on auto_simplify and drip feed settings
      // If auto_simplify is OFF, stories go to 'draft' for editorial review
      // If auto_simplify is ON: drip_feed ON = 'ready', drip_feed OFF = 'published'
      let storyStatus: string;
      let isPublished: boolean;
      
      if (!autoSimplifyEnabled) {
        // Editorial review required - story goes to 'draft' (arrivals)
        storyStatus = 'draft';
        isPublished = false;
        console.log(`📝 Auto-simplify disabled - creating story with 'draft' status for editorial review`);
      } else if (dripFeedEnabled) {
        // Auto-simplify ON + drip feed ON = 'ready' for scheduling
        storyStatus = 'ready';
        isPublished = false;
        console.log(`💧 Drip feed enabled - creating story with 'ready' status for scheduling`);
      } else {
        // Auto-simplify ON + drip feed OFF = immediate publish
        storyStatus = 'published';
        isPublished = true;
        console.log(`🚀 Auto-simplify enabled, no drip feed - creating story as published`);
      }
      savedStatus = storyStatus;
      savedPublished = isPublished;
      
      // Create new story with full multi-tenant support
      const insertData: any = {
        title: article.title,
        status: storyStatus,
        is_published: isPublished,
        tone: effectiveTone,
        writing_style: effectiveWritingStyle,
        audience_expertise: topicExpertise,
        slide_type: finalSlideType,
        quality_score: article.content_quality_score,
        skip_auto_illustration: generateIllustration === false,
        cover_illustration_url: usePublisherPhotos ? (article.image_url || null) : null,
        cover_photo_credit: usePublisherPhotos && article.image_url ? (article.image_credit || null) : null,
        // Attribution must come from the real article, not the topic's source list
        publication_name: (() => {
          try {
            const u = article.source_url || (article as any).canonical_url;
            return u ? new URL(u).hostname.replace(/^www\./, '') : publicationName;
          } catch {
            return publicationName;
          }
        })(),
        author: article.author && article.author !== 'contributor' ? article.author : null,
        // Lifecycle tracking
        simplified_at: new Date().toISOString(),
        is_auto_simplified: autoSimplifyEnabled, // Flag if automated
      };
      
      // Set appropriate IDs based on context - mutually exclusive
      if (isMultiTenant) {
        // Multi-tenant: use topic_article_id + shared_content_id
        if (topicArticleId) {
          insertData.topic_article_id = topicArticleId;
        }
        if (sharedContentId) {
          insertData.shared_content_id = sharedContentId;
        }
        console.log(`📖 Creating new multi-tenant story with topic_article_id: ${topicArticleId}, shared_content_id: ${sharedContentId}`);
      } else {
        // Legacy: use article_id only
        if (articleId) {
          insertData.article_id = articleId;
        }
        console.log(`📖 Creating new legacy story with article_id: ${articleId}`);
      }

      const { data: newStory, error: storyError } = await supabase
        .from('stories')
        .insert(insertData)
        .select('id')
        .single();

      if (storyError || !newStory) {
        // Race: another worker created the story for the same article between
        // our lookup and insert. Re-fetch and reuse instead of duplicating.
        if ((storyError as any)?.code === '23505') {
          console.warn('⚠️ Story insert hit unique conflict — reusing existing story to keep slide generation idempotent');
          let recovered: any = null;
          if (isMultiTenant && topicArticleId) {
            const { data } = await supabase
              .from('stories').select('id').eq('topic_article_id', topicArticleId).maybeSingle();
            recovered = data;
          }
          if (!recovered && articleId) {
            const { data } = await supabase
              .from('stories').select('id').eq('article_id', articleId).maybeSingle();
            recovered = data;
          }
          if (!recovered?.id) {
            throw new Error(`Story unique conflict but no existing row found: ${storyError?.message}`);
          }
          const deny = await requireFeedCaller(req, supabase, corsHeaders, { storyId: recovered.id });
          if (deny) return deny;
          storyId = recovered.id;
          console.log(`♻️ Recovered existing story ${storyId} after race`);
        } else {
          throw new Error(`Failed to create story: ${storyError?.message || 'unknown error'}`);
        }
      } else {
        storyId = newStory.id;
        console.log(`📖 Created ${isMultiTenant ? 'multi-tenant' : 'legacy'} story with ID: ${storyId}`);
      }
    }

    // Replace slides atomically (delete then insert)
    const { error: deleteSlidesError } = await supabase
      .from('slides')
      .delete()
      .eq('story_id', storyId);
    if (deleteSlidesError) {
      console.warn('⚠️ Could not delete existing slides (may be none):', deleteSlidesError);
    }

    const { data: insertedSlides, error: slidesError } = await supabase
      .from('slides')
      .insert(slides.map((slide, index) => ({
        story_id: storyId,
        slide_number: index + 1,
        content: slide.content,
        visual_prompt: slide.visualPrompt,
        alt_text: slide.altText
      })))
      .select('id, slide_number');

    if (slidesError) {
      console.error('❌ Failed to store slides:', slidesError);
    } else {
      const minN = Math.min(...(insertedSlides || []).map(s => s.slide_number));
      const maxN = Math.max(...(insertedSlides || []).map(s => s.slide_number));
      console.log('💾 Stored slides successfully', {
        inserted: insertedSlides?.length || 0,
        expected: targetSlideCount,
        minSlideNumber: Number.isFinite(minN) ? minN : null,
        maxSlideNumber: Number.isFinite(maxN) ? maxN : null
      });
    }

    // Upsert post copy for Instagram by replacing any prior row
    const { error: deletePostCopyError } = await supabase
      .from('story_social_content')
      .delete()
      .eq('story_id', storyId)
      .eq('platform', 'instagram');
    if (deletePostCopyError) {
      console.warn('⚠️ Could not delete existing social content (may be none):', deletePostCopyError);
    }

    const { error: postCopyError } = await supabase
      .from('story_social_content')
      .insert({
        story_id: storyId,
        platform: 'instagram',
        content_type: 'carousel_post',
        caption: postCopy.caption,
        hashtags: postCopy.hashtags,
        metadata: {
          ai_provider: actualProvider,
          tone_used: effectiveTone,
          expertise_level: topicExpertise,
          publication_name: publicationName
        }
      });

    if (postCopyError) {
      console.error('❌ Failed to store post copy:', postCopyError);
    } else {
      console.log('📱 Stored post copy successfully');
    }

    // Classify-on-ingest: give the new story a category immediately (non-blocking).
    try {
      const classifyTopicId = (article as any)?.topic_id || (typeof topicArticle !== 'undefined' ? (topicArticle as any)?.topic_id : null);
      if (classifyTopicId && storyId) {
        const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
        fetch(`${supabaseUrl}/functions/v1/classify-stories`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${serviceRoleKey}`,
            'x-service-token': serviceRoleKey,
          },
          body: JSON.stringify({ topicId: classifyTopicId, storyIds: [storyId], batchSize: 1 }),
        }).catch((e) => console.warn('⚠️ classify-stories trigger failed:', e?.message ?? e));
        console.log('🗂️ Triggered classification for story', storyId);
      }
    } catch (e) {
      console.warn('⚠️ Could not trigger classification:', e instanceof Error ? e.message : e);
    }



    // Trigger carousel image generation (non-blocking) using direct fetch with service role.
    // Only for stories that went live: drafts and ready (drip) stories get their picture
    // when they're published (Desk publish / publish-ready-stories), never before.
    if (generateIllustration === false) {
      console.log('⏭️ Skipping illustration generation - user opted out');
    } else if (!isLiveStory({ status: savedStatus, is_published: savedPublished })) {
      console.log(`⏭️ Skipping illustration - story saved as '${savedStatus}', picture waits until it's published`);
    } else if (brandSafePictures) {
      console.log('⏭️ Skipping illustration generation - brand-safe feed keeps the source picture');
    } else {
    try {
      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
      
      const illustrationResponse = await fetch(
        `${supabaseUrl}/functions/v1/story-illustrator`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${serviceRoleKey}`,
          },
          body: JSON.stringify({
            storyId,
            model: 'gpt-image-2-low', // Quick tier
            forceRegenerate: true,
            skipExistingImages: false,
            isAutomated: autoSimplifyEnabled // anonymity guard: block auto images for sexual-offence stories
          })
        }
      );
      
      if (!illustrationResponse.ok) {
        const errorText = await illustrationResponse.text();
        console.error('❌ Failed to trigger carousel generation:', {
          status: illustrationResponse.status,
          error: errorText,
          storyId
        });
      } else {
        const illustrationData = await illustrationResponse.json();
        console.log('🎨 Triggered carousel image generation successfully:', {
          storyId,
          illustrationUrl: illustrationData?.illustration_url,
          model: illustrationData?.model_used
        });
      }
    } catch (carouselError) {
      console.error('❌ Unexpected error in illustration generation:', {
        error: carouselError instanceof Error ? carouselError.message : String(carouselError),
        stack: carouselError instanceof Error ? carouselError.stack : undefined,
        storyId
      });
    }
    } // end generateIllustration else

    // Count the story against the owner's story allowance (no credits). Shadow until enforcement.
    try {
      const bearer = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
      const meterTopicId = storyId ? await topicIdForStory(supabase, storyId) : null;
      await meterUsage(supabase, {
        payerId: await topicOwner(supabase, meterTopicId), topicId: meterTopicId,
        actor: bearer === supabaseKey ? 'system' : 'user', kind: 'rewrite', stories: 1, refId: storyId,
      });
      await logApiUsage(supabase, { service_name: actualProvider || 'llm', operation: 'story_rewrite', topic_id: meterTopicId, user_id: await topicOwner(supabase, meterTopicId) });
    } catch (e) { console.warn('metering failed (non-critical)', e); }

    return new Response(
      JSON.stringify({ 
        success: true, 
        story_id: storyId,
        slides_count: slides.length,
        ai_provider: actualProvider,
        publication_name: publicationName,
        tone_used: effectiveTone,
        expertise_level: topicExpertise,
        enhanced_prompting: true,
        post_copy: postCopy,
        content_source: actualContentSource,
        is_snippet: isSnippet,
        final_slide_type: finalSlideType,
        multi_tenant: isMultiTenant,
        topic_article_id: topicArticleId,
        shared_content_id: sharedContentId
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.log(`❌ Error during enhanced slide generation: ${error.message}`);
    console.log('Error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });
    
    return new Response(
      JSON.stringify({ error: 'Story could not be written' }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});