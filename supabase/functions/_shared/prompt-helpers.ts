/**
 * Shared prompt building helpers for story illustration generation
 * Extracted for DRY code and consistency between illustrative and photographic styles
 */

interface SlideContent {
  content: string;
  type?: string;
}

/**
 * Finds which saved place name a piece of text is actually about.
 *
 * Word-aware, not substring: "prom" never matches "promenade".
 * Partial names work in both directions, so the saved entry "Towner Art
 * Gallery" still matches a story that only says "Towner", and the saved
 * entry "Towner" still matches "Towner Art Gallery" — but only when a
 * distinctive (non-generic) word lines up, so "Eastbourne Pier" can't be
 * claimed by a bare mention of "the pier".
 */
const PLACE_STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'at', 'in', 'on', 'and', 'for', 'de', 'la', 'st', 'saint',
]);

// Words that describe a *kind* of place rather than identify one.
const GENERIC_PLACE_WORDS = new Set([
  'gallery', 'galleries', 'theatre', 'theater', 'centre', 'center', 'park', 'gardens',
  'garden', 'road', 'street', 'avenue', 'lane', 'drive', 'square', 'pier', 'beach',
  'house', 'hall', 'museum', 'station', 'school', 'college', 'hospital', 'church',
  'library', 'market', 'bridge', 'car', 'park', 'seafront', 'promenade', 'town',
  'village', 'city', 'green', 'common', 'field', 'ground', 'grounds', 'club',
  'hotel', 'pub', 'inn', 'shop', 'store', 'arena', 'stadium', 'pavilion', 'bandstand',
]);

function placeTokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(t => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t))
    .filter(t => !PLACE_STOPWORDS.has(t));
}

export function matchPlaceName(text: string, names: string[]): string | null {
  if (!text || !names?.length) return null;
  const haystack = new Set(placeTokens(text));
  if (haystack.size === 0) return null;

  let best: string | null = null;
  let bestScore = 0;

  for (const name of names) {
    if (!name || typeof name !== 'string') continue;
    const tokens = placeTokens(name);
    if (tokens.length === 0) continue;

    const matched = tokens.filter(t => haystack.has(t));
    if (matched.length === 0) continue;

    const distinctive = matched.filter(t => !GENERIC_PLACE_WORDS.has(t));
    const ratio = matched.length / tokens.length;

    // Accept a full match, or a partial one anchored by a distinctive word.
    if (ratio < 1 && distinctive.length === 0) continue;
    if (ratio < 0.5 && distinctive.length === 0) continue;

    // Prefer more matched words, then the more distinctive/specific entry.
    const score = matched.length * 10 + distinctive.length * 5 + ratio;
    if (score > bestScore) {
      bestScore = score;
      best = name;
    }
  }

  return best;
}


/** The place-finding instructions, shared by the single and the combined prep call. */
function locationInstruction(landmarksList: string, regionContext: string): string {
  return `Identify any SPECIFIC LOCATION, BUILDING, or LANDMARK mentioned in this story.

KNOWN LOCAL LANDMARKS (use exact name if matched; any text after an em dash is the verified description of how it actually looks):
- ${landmarksList}

REGION: ${regionContext}

INSTRUCTIONS:
1. Look for named buildings, venues, parks, streets, or landmarks
2. If a known landmark is mentioned, use its EXACT name from the list
3. If that landmark has a verified description above, use THAT description verbatim — do not invent or substitute features
4. Otherwise include architectural style/era (e.g., "Victorian pavilion", "Art Deco theatre", "modernist gallery") and distinctive visual features from public knowledge

RETURN FORMAT (single line):
"[Exact Name] ([architectural style], [distinctive visual features])"

EXAMPLES:
- "Town art gallery (modernist white building with angular facade and floor-to-ceiling windows)"
- "Seafront theatre (Art Deco theatre with curved entrance canopy and distinctive signage)"
- "Chalk cliffs (dramatic white chalk cliffs overlooking the sea)"
- "Victorian pier (pleasure pier with ornate ironwork and domed pavilions)"

If NO specific location, building, or landmark is mentioned, return exactly: null

`;
}

/** Author-supplied description wins over anything the model invented (whole words, longest name first). */
function finishLocation(result: string, descriptions: Record<string, string>): string {
  const describedNames = Object.keys(descriptions).filter((name) => name && descriptions[name]);
  const bestName = matchPlaceName(result, describedNames);
  if (bestName) {
    const authored = `${bestName} (${String(descriptions[bestName]).slice(0, 400)})`;
    console.log('Using author-supplied landmark description:', authored);
    return authored;
  }
  console.log('Extracted location details:', result);
  return result;
}

/**
 * Extracts specific location/landmark details from story content
 * Cross-references against known topic landmarks for accurate naming
 * Returns: "Landmark Name (architectural description)" or null
 */
/** Receives the token usage of each prep call, so the caller can record its cost. */
export type PrepMeter = (usage: { prompt_tokens?: number; completion_tokens?: number } | null | undefined) => void;

export async function extractLocationDetails(
  slides: SlideContent[],
  openaiKey: string,
  knownLandmarks?: string[],
  region?: string,
  // Author-supplied "what it looks like" text, keyed by landmark name.
  // When the story matches one of these, the owner's words replace the
  // model's guesswork about the architecture.
  landmarkDescriptions?: Record<string, string> | null,
  meter?: PrepMeter
): Promise<string | null> {
  if (!openaiKey || slides.length === 0) {
    return null;
  }

  try {
    const storyText = slides.map(s => s.content).join('\n');
    const descriptions = landmarkDescriptions && typeof landmarkDescriptions === 'object'
      ? landmarkDescriptions
      : {};
    const landmarksList = knownLandmarks?.length 
      ? knownLandmarks
          .map(name => {
            const described = descriptions[name];
            return described ? `${name} — ${described}` : name;
          })
          .join('\n- ')
      : 'None specified';
    const regionContext = region || 'UK';
    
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
          content: `${locationInstruction(landmarksList, regionContext)}Story text:
${storyText.slice(0, 2000)}`
        }],
        max_completion_tokens: 100,
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      console.warn('Location extraction failed, skipping');
      return null;
    }

    const data = await response.json();
    meter?.(data?.usage);
    const result = data.choices?.[0]?.message?.content?.trim();
    
    // Handle null or empty responses
    if (!result || result.toLowerCase() === 'null' || result === '') {
      console.log('No specific location identified in story');
      return null;
    }
    
    return finishLocation(result, descriptions);
  } catch (error) {
    console.warn('Error extracting location:', error);
    return null;
  }
}

/**
 * Analyzes story tone using OpenAI to inform expression/mood guidance
 */
export async function analyzeStoryTone(
  slides: SlideContent[],
  openaiKey: string,
  meter?: PrepMeter
): Promise<string> {
  if (!openaiKey || slides.length === 0) {
    return 'balanced and informative';
  }

  try {
    const storyText = slides.map(s => s.content).join('\n');
    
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
          content: `Analyze the emotional tone of this news story in 3-5 words (e.g., "serious and somber", "uplifting and hopeful", "tense and urgent"):\n\n${storyText.slice(0, 1000)}`
        }],
        max_completion_tokens: 20,
      }),
    });

    if (!response.ok) {
      console.warn('Tone analysis failed, using default');
      return 'balanced and informative';
    }

    const data = await response.json();
    meter?.(data?.usage);
    return data.choices?.[0]?.message?.content?.trim() || 'balanced and informative';
  } catch (error) {
    console.warn('Error analyzing tone:', error);
    return 'balanced and informative';
  }
}

/**
 * Extracts key visual subject matter from story content using OpenAI
 * Enhanced to capture specific names, roles, gender, age, and physical characteristics
 * Now accepts optional location context to place subjects in authentic settings
 */
export async function extractSubjectMatter(
  slides: SlideContent[],
  openaiKey: string,
  storyTitle?: string,
  locationContext?: string | null,
  direction?: string,
  meter?: PrepMeter
): Promise<string> {
  if (!openaiKey || slides.length === 0) {
    return 'local news scene';
  }

  try {
    const storyText = slides.map(s => s.content).join('\n');
    const titleContext = storyTitle ? `Story Title: ${storyTitle}\n\n` : '';
    
    // Add location context if available
    const locationGuidance = locationContext 
      ? `\nLOCATION CONTEXT (incorporate into scene):
${locationContext}
When this location is relevant, describe the subject IN or NEAR this setting with architectural accuracy.
Example: "Councillor Sarah Thompson, 50s, standing in front of the Art Deco facade of Congress Theatre"\n`
      : '';
    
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
          content: `Describe the picture for this news story in 20-35 words for image generation.

CRITICAL REQUIREMENTS:
- SHOW THE STORY, not the announcement—if about flooding, show the flood; if about a new business, show the business in action
- The subject can be a place, an object, a group, an action or a person — pick whatever tells this story best
- INCLUDE SPECIFIC NAMES and roles only for people the story names (e.g., "MP Stephen Lloyd")
- Give gender and age only when the story states them; never assume a man by default
${locationGuidance}
${direction ? direction + '\n' : ''}
VARIETY NOTE: Avoid podiums, press conferences and media scrums unless the story is about a speech.

Example outputs (note the range):
- "Flood water up to car doors on a terraced street, sandbags stacked against front doors, seen from above"
- "Close-up of weathered hands sorting donated tins into crates at a food bank"
- "Councillor Sarah Thompson, woman in her 40s, examining architectural plans with the project team"
- "Empty seafront promenade at dawn, closed kiosk shutters, gulls on the railings"
- "A mixed group of teenagers and older volunteers planting trees along a park path"

${titleContext}Story text:
${storyText.slice(0, 2000)}`
        }],
        max_completion_tokens: 80,
      }),
    });

    if (!response.ok) {
      console.warn('Subject extraction failed, using default');
      return 'local news scene';
    }

    const data = await response.json();
    meter?.(data?.usage);
    return data.choices?.[0]?.message?.content?.trim() || 'local news scene';
  } catch (error) {
    console.warn('Error extracting subject:', error);
    return 'local news scene';
  }
}

export interface OwnLookIdeaInput {
  /** The owner's own description of the look, when they wrote one. */
  description?: string | null;
  /** The owner's own avoid line, when they wrote one. */
  avoid?: string | null;
  /** Verified place details for this story, if any. */
  location?: string | null;
  tone?: string | null;
  /** Extra direction, e.g. for an event group. */
  direction?: string | null;
  /** The owner's example pictures as data links, looked at in low detail. */
  examples?: string[];
}

/** A plain subject from the title, used when the idea writer cannot be reached. */
export function plainIdea(title?: string | null): string {
  const t = (title ?? '').replace(/\s+/g, ' ').trim();
  return t ? `One clear, simple picture that stands for this story: ${t}` : 'One clear, simple picture that stands for this story';
}

/** What the idea writer is asked, for a feed whose own examples and description set the look. Pure. */
export function ownLookIdeaBrief(storyText: string, storyTitle: string | null | undefined, input: OwnLookIdeaInput, withExamples: boolean): string {
  const style = input.description
    ? `"${input.description}"${withExamples ? ' The attached pictures are examples of it.' : ''}`
    : 'It is shown by the attached example pictures.';
  return `Choose the one picture that will illustrate this story, and describe it in 20-40 words for an artist.

THE STYLE this feed's pictures are made in: ${style}
${withExamples ? `Study the examples only to judge how this style works: how literal or abstract it is, how simple or detailed, and how many elements one picture holds.\n` : ''}
HOW TO CHOOSE:
- Conceive the picture the way this style would. If the style is graphic or symbolic, give ONE single graphic idea (an object, a symbol, a visual metaphor). If the style shows scenes, give one scene.
- Use only as many elements as ${withExamples ? 'the examples have' : 'the style suggests'}. Fewer is better.
- ${withExamples ? 'Never reuse the subjects of the example pictures. ' : ''}Subjects named in the style description are examples of the approach, not fixed content: choose a fresh idea that belongs to THIS story, so pictures differ from story to story.
- Do not default to a person at a screen, hands on a phone or a meeting, unless the style clearly shows scenes like that.
- Sad or serious stories get a restrained, respectful idea, never a playful one.${input.tone ? ` This story's tone: ${input.tone}.` : ''}
- No text, letters, logos or brand marks. Name a real person only if the story names them.
- Describe only what is in the picture. Do not describe the style, colours or materials.${input.avoid ? `\n- This feed avoids: ${input.avoid}` : ''}${input.location ? `\n- If the place matters to the story, it is: ${input.location}` : ''}${input.direction ? `\n- ${input.direction}` : ''}

Reply with the description only.

${storyTitle ? `Story title: ${storyTitle}\n\n` : ''}Story text:
${storyText.slice(0, 2000)}`;
}

/**
 * Idea writer for an own-look feed: one picture idea for the story, conceived the way the owner's
 * style would. Takes the place of extractSubjectMatter and the scene direction for those feeds.
 * Looks at the owner's examples; if that call fails it tries once with words only, then falls back to the title.
 */
export async function writeOwnLookIdea(
  slides: SlideContent[],
  openaiKey: string,
  storyTitle: string | null | undefined,
  input: OwnLookIdeaInput,
  meter?: PrepMeter,
  fetcher: typeof fetch = fetch
): Promise<string> {
  if (!openaiKey || slides.length === 0) return plainIdea(storyTitle);
  const storyText = slides.map(s => s.content).join('\n');
  const examples = (input.examples ?? []).slice(0, 3);
  const ask = async (withExamples: boolean): Promise<string | null> => {
    try {
      const text = ownLookIdeaBrief(storyText, storyTitle, input, withExamples);
      const response = await fetcher('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gpt-5.4-mini',
          reasoning_effort: 'none',
          messages: [{
            role: 'user',
            content: withExamples
              ? [{ type: 'text', text }, ...examples.map((url) => ({ type: 'image_url', image_url: { url, detail: 'low' } }))]
              : text,
          }],
          max_completion_tokens: 100,
        }),
      });
      if (!response.ok) { console.warn(`Picture idea failed (${response.status})${withExamples ? ', with examples' : ''}`); return null; }
      const data = await response.json();
      meter?.(data?.usage);
      return data.choices?.[0]?.message?.content?.trim() || null;
    } catch (error) {
      console.warn('Error writing picture idea:', error);
      return null;
    }
  };
  return (examples.length > 0 ? await ask(true) : null) ?? await ask(false) ?? plainIdea(storyTitle);
}

/**
 * Builds illustrative editorial cartoon prompt with print-made aesthetic
 * Place-specific accuracy only when story content warrants it
 * Now accepts optional locationHint for landmark-accurate rendering
 */

/** Darkest ink for illustrations: a deep shade of the accent's own hue instead of black (lifts the picture, like two-colour riso). */
export function deepInkFor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#1F2433';
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const s = 0.38, l = 0.17;
  const a = s * Math.min(l, 1 - l);
  const f = (k0: number) => { const k = (k0 + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

function hueOf(hex: string): { h: number; s: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h: (h * 60 + 360) % 360, s };
}

/** Warm foil for cool feeds, cool foil for warm feeds (Jon McNaught-style temperature contrast). */
export const WARM_FOIL = '#C8766A'; // chalky terracotta
export const COOL_FOIL = '#7C94AC'; // dusty slate blue

/** Third, complementary ink: one quiet contrasting colour used on one or two focal shapes. */
export function foilInkFor(hex: string): string {
  const c = hueOf(hex);
  if (!c || c.s < 0.12) return WARM_FOIL; // greys and unknowns read best against warm terracotta
  // Greens, teals, blues and violets are cool → warm foil. Reds, pinks, oranges, yellows are warm → cool foil.
  return c.h >= 90 && c.h < 290 ? WARM_FOIL : COOL_FOIL;
}

/** Paper colour for every drawn style: clean white, never cream or yellowed. */
export const PAPER_WHITE = '#FFFFFF';

/** No frames on any picture: the image runs to every edge. */
export const NO_FRAME_RULE =
  'FULL BLEED: the picture runs edge to edge. No border, frame, outline box, margin, mat, vignette, torn or deckled paper edge, drop shadow, mockup or picture-within-a-picture.';

/** Paper must be clean white — models drift to cream/yellow "vintage" paper otherwise. */
export const WHITE_PAPER_RULE =
  `PAPER: clean bright white (${PAPER_WHITE}, at most a barely-warm #FAFAF8). Never cream, ivory, beige, yellowed, tea-stained, parchment or aged paper. White areas must read as pure white.`;

const deepInkRule = (ink: string, accent: string, foil: string) => `
INKS (CRITICAL) — three inks printed on white paper, each with one job:
- Deep ink ${ink}: outlines, shadows and the darkest masses (about 25–30% of the picture). A deep shade of the accent's own hue (dark navy for blue, dark plum/burgundy for red/pink, deep forest for green). Never pure black.
- Accent ${accent} and its lighter tints: the main colour (about 25–30%).
- Foil ${foil}: one quiet complementary colour on just ONE or TWO focal shapes (a road, a roof, one vehicle, one coat) — about 10–15%. It warms or cools the scene; it is never scattered.
- White paper shows through for the rest (about 30–40%).
No fourth colour, no blends between inks, no gradients. The image must read light and airy overall, like a riso print, not heavy or murky.
${WHITE_PAPER_RULE}
${NO_FRAME_RULE}
`;

/** Complete briefs for the four non-house styles; shared by story and event group pictures so both draw alike. */
export function customStyleBrief(style: string, subject: string, title: string, placeLine: string, primaryColor: string): string | null {
  switch (style) {
    case 'cartoon':
      return `Original editorial cartoon illustrating: ${subject}. Story: "${title}".${placeLine} ` +
        `Hand-drawn comic linework with confident ink outlines, exaggerated but warm character expressions, ` +
        `bright flat colour fills, simple staging, generous negative space, 3:2 landscape. ` +
        `No text, letters, numbers or captions. No photographic realism, no 3D rendering, no copied characters or named artist styles. ` +
        `${WHITE_PAPER_RULE} ${NO_FRAME_RULE}`
    case 'bw_editorial_photo':
      return `Aged black-and-white editorial news photograph of: ${subject}. Story: "${title}".${placeLine} ` +
        `Authentic mid-century press photography: silver-gelatin tonal range, visible film grain, slight print wear, ` +
        `natural available light, candid documentary framing, 35mm perspective, 3:2 landscape. ` +
        `Strictly monochrome — no colour anywhere. No text or watermarks. No illustration, no CGI. ${NO_FRAME_RULE}`
    case 'anime':
      return `Original editorial anime scene depicting: ${subject}. Story: "${title}".${placeLine} ` +
        `Modern cel-shaded anime aesthetic: clean linework, expressive faces, saturated skies, painterly backgrounds, ` +
        `cinematic wide framing, 3:2 landscape. ` +
        `No text or subtitles. Do not copy any named studio, franchise or existing character. No photographic realism. ${NO_FRAME_RULE}`
    case 'illustrated_icon':
      return `Bold minimal spot illustration for: ${subject}. Story: "${title}".${placeLine} ` +
        `One single clear visual idea, thick uniform strokes, simple geometric shapes, two or three flat colours ` +
        `(${primaryColor} as the accent) on a clean white background, large amounts of empty space, centred, 3:2 landscape. ` +
        `No text, no shading, no gradients, no scenery clutter, no photographic detail. ${WHITE_PAPER_RULE} ${NO_FRAME_RULE}`
    default:
      return null
  }
}

export type IllustrativePromptVariant = 'current' | 'handmade' | 'quick';

/** Low-cost tiers blur fine lines and faces into mush, so their brief asks for big cut-paper shapes only. */
export function illustrativeVariantForQuality(quality?: string | null): IllustrativePromptVariant {
  return quality === 'low' ? 'quick' : 'current';
}

export function buildIllustrativePrompt(
  tone: string,
  subject: string,
  publicationName?: string,
  primaryColor: string = '#10B981',
  region?: string,
  locationHint?: string | null,
  variant: IllustrativePromptVariant = 'current'
): string {
  const expressionGuidance = tone.includes('serious') || tone.includes('somber') || tone.includes('urgent')
    ? 'subtle expressions, thoughtful demeanor'
    : tone.includes('uplifting') || tone.includes('hopeful') || tone.includes('positive')
    ? 'warm expressions, engaged demeanor'
    : 'neutral expressions, professional demeanor';
  const ink = deepInkFor(primaryColor);
  const foil = foilInkFor(primaryColor);
  const inkRule = deepInkRule(ink, primaryColor, foil);

  // Only add regional guidance if the subject actually mentions local/place elements
  // This prevents e.g. zoo stories getting seaside backgrounds
  const subjectLower = subject.toLowerCase();
  const mentionsLocalPlace = region && (
    subjectLower.includes('seafront') ||
    subjectLower.includes('promenade') ||
    subjectLower.includes('pier') ||
    subjectLower.includes('beach') ||
    subjectLower.includes('high street') ||
    subjectLower.includes('town centre') ||
    subjectLower.includes('town hall') ||
    subjectLower.includes(region.toLowerCase()) ||
    subjectLower.includes('local street') ||
    subjectLower.includes('bandstand') ||
    subjectLower.includes('harbour') ||
    subjectLower.includes('marina')
  );

  const placeGuidance = mentionsLocalPlace ? `
PLACE-SPECIFIC ELEMENTS (${region}):
- PRIORITIZE STORY CONTEXT: The image should illustrate the STORY'S subject matter, not default to famous landmarks
- Use ${region}'s own real architectural styles and local vernacular as BACKGROUND context, not as the main subject
- Landmarks (pier, seafront, etc.) should ONLY appear if directly relevant to the story—do NOT use them as generic backdrops
- Focus on: everyday streetscapes, local shops, residential areas, community spaces, workplaces—whatever the story actually depicts
- If the story is about a person, business, or event: show THAT context, not tourist attractions
- Details authentic to ${region}: signage, street furniture, weather, architecture—but keep it contextually appropriate to the story
` : '';

  // Location accuracy section for identified landmarks
  const locationAccuracy = locationHint
    ? (variant === 'handmade' ? `
LOCATION (silhouette only):
Suggest "${locationHint}" through its overall silhouette and one or two unmistakable shapes.
The bracketed description above is the verified appearance of this place — it overrides any other idea of how it looks.
No architectural detail, no window counts, no ornament — a recognisable outline cut from flat ink.
` : `
LOCATION ACCURACY (authoritative description):
Render "${locationHint}".
Any description in brackets is a VERIFIED description of the real building and must be followed exactly — its massing, proportions, roofline, window pattern and unmistakable features. Do not substitute a generic or remembered version, and do not add features it does not mention.
Express it through the big shapes that make it recognisable, stylized to match the print aesthetic — accuracy of form, not fussy detail.
`)
    : '';

  if (variant === 'quick') {
    const quickInkRule = inkRule.replace('outlines, shadows and the darkest masses', 'hard-edged shadow shapes and the darkest masses only (never outlines or lines)');
    return `SIMPLE SCREEN-PRINT ILLUSTRATION for ${publicationName || 'local news publication'}. Subject: ${subject}

Make it look like a bold, simple screen-print poster: flat shapes, soft-spoken shadow and white space, and just enough detail to tell the story. Simple, but still a finished illustration.

SHAPES (most important):
- The picture is built from about 12 to 20 flat shapes. One clear subject, a middle ground and a simple background.
- Keep 2 or 3 telling details that explain the story (a bus stop sign, a shop awning, a row of windows as simple blocks). Drop everything else.
- Nothing smaller than a hand at the picture's scale.
- NO outlines and NO contour lines. Every edge is where one flat colour meets another.
- Separate shapes with negative space: leave a sliver of white paper between a figure and the wall behind it, between a roof and the sky.

LIGHT AND SHADOW (this is how form is shown):
- Form comes from one slight, flat, hard-edged shadow shape on the side away from the light — a slightly darker tint of the colour it sits on.
- A coat fold, a doorway, the underside of an awning: a shadow shape, never a line.
- Keep shadows quiet and few; most of each shape stays a single flat colour.

PEOPLE:
- Faces carry basic features, but every feature is a flat colour or shadow SHAPE, never a line:
  - eyes: two small flat shadow shapes (a slightly darker tint of the face colour, or the deep ink)
  - mouth: one small flat shadow shape
  - a hair shape that sets the head's outline
- Expression comes from the shape and placement of those few shapes: a mouth shape tilted up reads warm, level reads calm, tilted down reads serious; eyes set low in the face read thoughtful.
- Keep the features small and quiet — they are the smallest shapes in the picture, and most of the face stays one flat colour.
- NO eye whites, NO pupils, NO irises, NO teeth, NO wrinkles, NO hair strands, NO nose drawn as a line.
- Figures can face any way; side and three-quarter views read well. In profile, one eye shape and one mouth shape are enough.
- Bodies are simple flat shapes with one or two clothing cues (a coat collar, a scarf, a hi-vis vest). Hands as simple mitten shapes, no fingers.
- Mood (${expressionGuidance}) comes from those face shapes plus posture and composition.

BACKGROUND:
- Buildings, trees and crowds are big simple masses; windows as a few flat blocks at most. No bricks, tiles, individual leaves or fussy street furniture.
- Generous areas of plain white paper.
${placeGuidance}${locationAccuracy ? `\nPLACE: suggest "${locationHint}" only through its overall silhouette — one recognisable outline shape, no architectural detail.\n` : ''}${quickInkRule}
TEXTURE: only a light, even print grain inside the flat colours. Never drawn texture.

COMPOSITION: bold, graphic, reads instantly at thumbnail size. Landscape 3:2.

FORBIDDEN:
❌ Faces drawn with lines: no outlined eyes, no eye whites, no pupils, no teeth, no wrinkle lines
❌ Outlines or contour lines around any shape, thick or thin
❌ Fine lines, hatching, stippling, scribbles, pen or pencil work
❌ Clutter, patterns, tiny objects, background crowds of small figures
❌ Gradients, soft shading, shadows with soft edges, 3D, photorealism
❌ Pure black or heavy near-black areas
❌ Cream, ivory, beige or yellowed paper
❌ Borders, frames, margins or vignettes
❌ Text, logos, speech bubbles
❌ Childish cartoon style

BENCHMARK: a confident mid-century screen-print poster — flat, graphic and clear, with a little detail where the story needs it.`;
  }

  if (variant === 'handmade') {
    return `HAND-MADE SCREEN PRINT for ${publicationName || 'local news publication'}. Subject: ${subject}

This must look like a limited-edition screen print sold in a gallery shop — cut by hand, printed in three inks on clean white paper. Restraint is the whole point: when in doubt, remove detail.

DETAIL BUDGET (the most important rule):
- Build the ENTIRE picture from roughly 8 to 15 large flat shapes. Count them.
- No element smaller than a human hand at the picture's scale. Delete anything smaller.
- One foreground subject, one middle ground, one background. Nothing else.
- Under-detailed is correct. Over-detailed is a failure.

INK LIMIT:
- Exactly three inks on white paper: deep ink (${ink}, a dark shade of the accent hue — never black), the accent (${primaryColor}), and a small complementary foil (${foil}) on one or two shapes only.
- Flat fills only. NO shading, NO gradients, NO blended or mixed tones, NO fourth hue.
- Overlap of inks may darken, as real ink does — nothing else.

SHAPE LANGUAGE:
- Hand-cut edges: slightly irregular, like lino or a cut paper stencil. Never vector-smooth.
- Figures reduced to essential silhouettes: a hair shape, a jaw, a single nose line. No rendered eyes, no expressions, no fingers.
- Backgrounds as silhouette masses — a whole stand of trees as one shape, a crowd as one shape, water as repeating white flecks, foliage as a repeated cut mark.
${placeGuidance}${locationAccuracy}${inkRule}
TEXTURE (only from the printing, never from drawing):
- Fine paper grain across the whole sheet, visible speckle in flat areas — the paper itself stays white, never cream.
- Slight registration shift between inks, a little ink starvation at edges.
- Texture must NEVER come from extra lines, hatching, stippling as drawing, or added small marks.

COMPOSITION:
- Bold, simple, poster-like. Big empty areas are good.
- Strong silhouette read at thumbnail size.
- Landscape 3:2 format for editorial cover use.

VISUAL APPROACH: ${expressionGuidance}, conveyed by posture and composition, not facial detail.

FORBIDDEN:
❌ Cross-hatching, stippling, pen work or any fine linework
❌ Gradients, airbrush, soft shadows, glow, depth-of-field
❌ Photorealism, 3D rendering, digital polish
❌ More than three inks
❌ Cream, ivory, beige or yellowed paper
❌ Borders, frames, margins or vignettes
❌ Small background details, clutter, crowds of tiny objects
❌ Text, logos, speech bubbles, graphic design furniture
❌ Pure black or heavy near-black areas
❌ Childish cartoon style

BENCHMARK: A mid-century screen-printed travel or public-information poster, reprinted today by a small studio — flat, graphic, textured, confidently simple.`;
  }

  return `PRINT-MADE EDITORIAL ILLUSTRATION for ${publicationName || 'local news publication'}. Subject: ${subject}

CRITICAL AESTHETIC MANDATE - Screen Print / Risograph Style:
- FLAT COLOR FILLS with visible print texture and grain (like risograph or screen print)
- Clean DEEP-INK OUTLINES (${ink}) defining shapes (hand-drawn quality, not digital vector)
- LIMITED PALETTE: deep ink ${ink} (never pure black), accent color (${primaryColor}) and its lighter tints, a small complementary foil ${foil} on one or two shapes, on clean white paper - printed ink aesthetic
- Fine PAPER TEXTURE visible throughout, but the paper stays white (never newsprint-yellow or cream)
- Slight registration shifts and imperfections (authentic print quality)
${placeGuidance}${locationAccuracy}${inkRule}
COMPOSITION STYLE - Jon McNaught / Edward Hopper Influence:
- Architectural, modernist composition with LARGE SIMPLE SHAPES
- Bold geometric forms filling the frame (buildings, landscapes, objects)
- Strong use of negative space and shadow shapes
- Cinematic perspective with narrative depth

VISUAL APPROACH: ${expressionGuidance}
- Human figures simplified to essential shapes (not detailed faces)
- Environmental storytelling through architecture and setting
- Mood conveyed through composition and light/shadow balance

PRINT TEXTURE REQUIREMENTS (CRITICAL):
- Visible grain structure like risograph or linocut
- Ink texture with slight imperfections and variations
- Hand-crafted feel, NOT smooth digital rendering
- White paper visible in lighter areas

TECHNICAL EXECUTION:
- Bold confident linework (hand-drawn quality)
- Flat color areas with print texture overlay
- High contrast with intentional tonal shifts
- Landscape 3:2 format optimized for editorial cover use

FORBIDDEN ELEMENTS:
❌ Smooth digital gradients or vector perfection
❌ Detailed pen work or cross-hatching
❌ Photorealistic rendering or CGI aesthetics
❌ Text, speech bubbles, or graphic design elements
❌ Pure black or heavy near-black areas
❌ Cream, ivory, beige or yellowed paper
❌ Borders, frames, margins or vignettes
❌ Childish cartoon style

QUALITY BENCHMARK: Think mid-century editorial illustration meets contemporary screen print art - authentic, textured, print-made aesthetic suitable for serious editorial publication.`;
}

/**
 * Builds photographic documentary prompt (new photographic style)
 * Place-specific accuracy only when story content warrants it
 * Now accepts optional locationHint for landmark-accurate rendering
 */
export function buildPhotographicPrompt(
  tone: string,
  subject: string,
  publicationName?: string,
  primaryColor?: string,
  region?: string,
  locationHint?: string | null
): string {
  // Determine lighting guidance based on tone
  const lightingGuidance = tone.includes('serious') || tone.includes('somber') || tone.includes('urgent')
    ? 'dramatic natural overcast daylight with moody atmospheric depth, creating tension and subdued drama'
    : tone.includes('uplifting') || tone.includes('hopeful') || tone.includes('positive')
    ? 'warm golden hour light with rich contrast and cinematic glow, creating optimistic yet grounded mood'
    : 'dynamic natural daylight with strong shadows and textural contrast';

  // Determine moment/composition guidance
  const momentGuidance = tone.includes('urgent') || tone.includes('tense')
    ? 'captured mid-action with dramatic angles, showing raw movement and visceral energy'
    : tone.includes('somber') || tone.includes('reflective')
    ? 'quiet contemplative moment with cinematic framing, environmental storytelling through gritty textures and weathered details'
    : 'candid authentic moment with dramatic composition, documentary-style environmental storytelling emphasizing raw reality';

  // Only add regional guidance if the subject actually mentions local/place elements
  // This prevents e.g. zoo stories getting seaside backgrounds when the zoo is inland
  const subjectLower = subject.toLowerCase();
  const mentionsLocalPlace = region && (
    subjectLower.includes('seafront') ||
    subjectLower.includes('promenade') ||
    subjectLower.includes('pier') ||
    subjectLower.includes('beach') ||
    subjectLower.includes('high street') ||
    subjectLower.includes('town centre') ||
    subjectLower.includes('town hall') ||
    subjectLower.includes(region.toLowerCase()) ||
    subjectLower.includes('local street') ||
    subjectLower.includes('bandstand') ||
    subjectLower.includes('harbour') ||
    subjectLower.includes('marina')
  );

  const placeAccuracyGuidance = mentionsLocalPlace ? `

PLACE-SPECIFIC ACCURACY (${region}):
- CRITICAL: Illustrate the STORY'S actual subject—do NOT default to famous landmarks as backgrounds
- Famous landmarks (pier, seafront, beachfront) should ONLY appear if the story is specifically ABOUT that location
- PREFERRED SETTINGS: Local streets, residential areas, shops, workplaces, community spaces, parks—everyday ${region} life
- Architecture must be AUTHENTIC to ${region}: Victorian terraces, Georgian facades, flint walls, Art Deco elements, local vernacular
- Street details: UK signage, lampposts, phone boxes, bus stops, shop fronts—authentic British urban/suburban context
- If story is about a PERSON: focus on their environment (office, shop, home, meeting venue)—not tourist attractions
- If story is about a BUSINESS: show the business context, not the seafront
- If story is about an EVENT: show the event venue/activity, not landmarks
- Weather and light: UK climate—overcast, soft light, occasional dramatic coastal light when genuinely appropriate
- ONLY use coastal elements (pier, promenade, beach) when the story EXPLICITLY involves the seafront
` : '';

  // Location accuracy section for identified landmarks
  const locationAccuracy = locationHint ? `

LOCATION ACCURACY (authoritative description):
Render "${locationHint}".
Any description in brackets is a VERIFIED description of the real place and must be followed exactly — massing, proportions, materials, roofline, window pattern and distinctive features. Do not substitute a generic or remembered version, and do not invent features it does not mention.
Capture the real-world appearance as it would be photographed on location.
` : '';

  return `Cinematic editorial photography for ${publicationName || 'news publication'}. Subject: ${subject}.

PHOTOREALISTIC MANDATE: Absolutely NO illustration, cartoon, CGI, digital art, or stylized rendering. Must be authentic photojournalism with documentary grit.
${placeAccuracyGuidance}${locationAccuracy}
CINEMATIC DOCUMENTARY STYLE: 
${lightingGuidance}. Embrace dramatic natural light, strong shadows, and atmospheric depth. Think gritty documentary realism with cinematic composition—not polished studio work. Raw, textured, authentic with visual drama.

DOCUMENTARY MOMENT: ${momentGuidance}. Authentic, unposed, real-world setting with dramatic framing and compelling angles.

VISUAL APPROACH:
- Gritty realism: weathered surfaces, textured environments, raw authenticity
- Dramatic composition: dynamic angles, strong leading lines, cinematic framing
- Environmental drama: atmospheric depth, layered foreground/background, storytelling through setting
- Natural tension: contrast between light and shadow, dramatic but never artificial

TECHNICAL SPECIFICATIONS:
- 35-85mm perspective with slight wide-angle bias for environmental drama
- Shallow to moderate depth of field for cinematic subject isolation
- Modern digital camera quality with rich tonal range and textural detail
- 3:2 landscape aspect ratio (cinematic photojournalism format)

COMPOSITION:
- Cinematic framing: rule of thirds, dynamic diagonals, dramatic perspective
- Environmental storytelling with gritty textural details
- Human scale with dramatic spatial relationships
- Layered composition showing depth and context

VISUAL STYLE REFERENCE: Steve McCurry's dramatic environmental portraits, Sebastião Salgado's gritty social documentary, Magnum Photos' cinematic realism—dramatic yet authentic, gritty yet beautiful, documentary with visual impact.

QUALITY CONTROL CHECKLIST:
✓ Real-world setting with gritty textural authenticity
✓ Dramatic natural lighting with strong shadows
✓ Photorealistic with cinematic composition
✓ Raw materials, weathered textures, environmental drama
✓ Documentary candid moment with visual tension
✓ Cinematic photojournalism aesthetic
✓ Dramatic yet completely realistic
${mentionsLocalPlace ? `✓ Architecture and setting authentic to ${region}` : ''}

CRITICAL: Must look like it was captured by a master photojournalist seeking the decisive dramatic moment—cinematic composition with documentary authenticity. Gritty realism with visual drama, never losing believability.`;
}

/**
 * Stage one of the satirical pipeline: a text model reads the story and
 * writes the cartoon CONCEPT — the target, the irony, and a single visual
 * metaphor. Image models cannot invent satire; the joke must be written
 * before anything is drawn.
 */
export async function generateSatiricalGag(
  slides: SlideContent[],
  openaiKey: string,
  storyTitle?: string,
  meter?: PrepMeter
): Promise<string | null> {
  if (!openaiKey || slides.length === 0) return null;

  try {
    const storyText = slides.map(s => s.content).join('\n');
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-5.4-mini',
        reasoning_effort: 'medium',
        messages: [{
          role: 'user',
          content: `You are a veteran British editorial cartoonist — the tradition of Private Eye, The Spectator, Matt in the Telegraph, Peter Brookes and Steve Bell. You are writing the concept for a single-panel pocket cartoon. The illustrator will draw exactly what you write, so the JOKE lives entirely in your concept.

WHAT MAKES IT SATIRE (not illustration):
- A literal depiction of the story is a FAILURE. "Commuters waiting on a platform looking annoyed" is not a cartoon. It is a photo caption.
- Satire exposes a gap: between official language and reality, between pomp and pettiness, between promise and delivery, between who pays and who benefits.
- The image must contain a CONCEIT — an absurd twist, inversion, escalation or literalised phrase — that a reader "gets" in two seconds, with a small wry exhale.

PROCESS (think privately, output only the final answer):
1. Find the real target: the institution, policy, spin or self-interest behind the story. Never the victims or ordinary residents.
2. Draft THREE candidate conceits, one from each lens:
   a) BUREAUCRATIC FARCE — process eclipsing purpose (consultations, phases, task forces, signage, risk assessments, forms, queues).
   b) LITERALISED SPIN — take the official phrase or euphemism completely literally ("streamlined", "pause", "investment", "listening exercise", "temporary").
   c) GRANDIOSE vs PETTY — glossy promises, brochures, artist's impressions and plaques colliding with damp, cone-strewn British reality. Or a time/scale escalation (archaeologists excavating the roadworks; a queue so long it has its own weather).
3. Critique each: Is it funny without words? Is the twist visible, not explained? Is it about the story specifically, not generic? Is it punching up? Pick the sharpest. Make it more specific and more absurd, then cut anything that dilutes it.

CAST THE RIGHT TARGET: the figure in the scene must be whoever actually holds responsibility in THIS story — the rail operator, developer, water company, police chief, council officers or cabinet, government department, MP, landlord, business owner, quango. Do NOT default to a mayor.
- Mayors in most English towns are ceremonial and hold no executive power. A mayor, chain of office, ribbon-cutting or giant scissors may appear ONLY if the story is literally about a mayor, a civic ceremony or an official opening. Otherwise they are banned — they are a cliché and an inaccurate depiction.
- Avoid repeating stock set-pieces; find the imagery specific to this story's subject (its trains, pipes, planning drawings, beach huts, hospital corridors, etc.).

BRITISH VISUAL VOCABULARY (use only when apt, never as decoration): consultant with clipboard and lanyard, hi-vis tabard over a suit, executive with a glossy brochure, brass plaque, traffic cones, Heras fencing, "phase two" hoardings, tea urn in a draughty hall, damp anoraks, umbrellas turned inside out, a sardonic seagull on a bollard, a dog walker oblivious in the background.

CONSTRAINTS:
- No captions, speech bubbles or legible words — the drawing alone carries it. At most ONE short sign may appear if it is the punchline, and only if essential; prefer none.
- Archetypes, not identifiable real people.
- Policy rows, crime crackdowns, planning, transport, councils, MPs, culture and business stories are ALL fair game: satirise the institution, the policy or the spin, never victims.
- Only if the story is centrally about a death, serious injury, abuse or the suffering of identifiable people, return exactly: null

RETURN FORMAT (exactly these four lines, nothing else):
TARGET: <who/what is mocked>
IRONY: <the gap being exposed, one sentence>
GAG: <the conceit in one punchy sentence, as an editor would pitch it>
SCENE: <the drawable scene, 60-100 words: foreground figures and their exact expressions and poses, the single absurd element that delivers the joke, key props, setting, and where the eye lands first>

${storyTitle ? `Story title: ${storyTitle}\n\n` : ''}Story text:
${storyText.slice(0, 3500)}`
        }],
        max_completion_tokens: 6000,
      }),
    });

    if (!response.ok) {
      console.warn('Satirical gag request failed:', response.status, await response.text());
      return null;
    }
    const data = await response.json();
    meter?.(data?.usage);
    const raw = data.choices?.[0]?.message?.content?.trim();
    if (!raw || !raw.includes('SCENE:')) {
      console.warn('Satirical gag declined/empty:', {
        finish: data.choices?.[0]?.finish_reason,
        raw: (raw || '').slice(0, 300),
      });
      return null;
    }
    return raw.slice(Math.max(0, raw.lastIndexOf('TARGET:')));
  } catch (error) {
    console.warn('Satirical gag generation failed:', error);
    return null;
  }
}

/**
 * Stage two: wrap the gag concept in the broadsheet cartoon style brief.
 * The SCENE line carries the joke; everything else is draughtsmanship.
 */
export function buildSatiricalPrompt(
  gag: string,
  publicationName?: string
): string {
  const field = (key: string) =>
    gag.match(new RegExp(`${key}:\\s*(.+?)(?=\\n[A-Z]+:|$)`, 's'))?.[1]?.trim();
  const scene = field('SCENE') || gag;
  const conceit = field('GAG');
  const target = field('TARGET');
  const irony = field('IRONY');

  return `SATIRICAL EDITORIAL CARTOON for ${publicationName || 'a British news publication'}, in the broadsheet tradition of Private Eye and The Spectator.

THE CONCEPT (context for the artist — do not write any of this in the image):
${target ? `Target: ${target}\n` : ''}${irony ? `Irony: ${irony}\n` : ''}${conceit ? `Gag: ${conceit}\n` : ''}
THE SCENE (draw exactly this — the absurd element must be unmistakable and central):
${scene}

STYLE — British satirical ink cartoon:
- Pen and ink with loose watercolour wash, on clean white paper (never cream or yellowed)
- Confident, scratchy hand-drawn linework with cross-hatching for shade
- Exaggerated caricature proportions: big heads, expressive hands, telling body language
- Muted, slightly dingy palette — tobacco browns, slate greys, washed-out blues, one small spot of stronger colour for emphasis
- Figures clearly symbolic or archetypal (the official, the developer, the taxpayer), not portraits of real named individuals

COMPOSITION:
- Single panel, landscape 3:2
- One clear focal gag readable at thumbnail size
- Background sketched lightly so the joke dominates

FORBIDDEN:
❌ Any text, captions, speech bubbles, labels or signage with words
❌ Borders, frames, panel outlines or margins — the drawing runs edge to edge
❌ Photorealism, 3D rendering, smooth digital vector look
❌ Cute or childish cartoon style
❌ Gore, cruelty toward victims, or mockery of the powerless

BENCHMARK: A pocket cartoon from a British broadsheet — wry, draughtsmanlike, slightly unkind to the powerful, and funny before you read a word.`;
}
