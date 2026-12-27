// House style reference pictures.
//
// These are existing covers that define the look we want new pictures to match.
// They are attached to OpenAI image requests through the image-edits route as
// STYLE guidance only — never as content to reproduce.
//
// Only newer models (GPT Image 2 and later) receive references; GPT Image 1.5
// keeps its plain generation path unchanged.

import { sizedReferenceUrl } from './styleCard.ts';

export const HOUSE_STYLE_REFERENCE_URLS: string[] = [
  'https://fpoywkjgdapgjtdeooak.supabase.co/storage/v1/object/public/visuals/story-4ba87434-8e79-44d2-a4fc-d680e9929705-1789491592454.webp',
  'https://fpoywkjgdapgjtdeooak.supabase.co/storage/v1/object/public/visuals/story-badac434-60df-4867-bbf7-d8f7aca94053-1789491725513.webp',
];

export const STYLE_REFERENCE_NOTE =
  '\n\nSTYLE REFERENCE: The attached image(s) are examples of the required house style only. ' +
  'Match their artistic treatment, palette handling, level of abstraction, lighting, composition ' +
  'balance and finish as closely as possible. Do NOT copy their subject matter, characters, ' +
  'text or scene — illustrate the new subject described above in that same style. ' +
  'Match the AMOUNT of detail as strictly as the look: the same small number of distinct flat ' +
  'shapes, the same flatness, the same ink count, the same level of abstraction in faces and ' +
  'backgrounds. If unsure, draw LESS than the reference — under-detailing is preferred to ' +
  'over-detailing.';

export interface StyleReferenceBlob {
  blob: Blob;
  name: string;
  width?: number | undefined;
}

/**
 * Downloads the house style references. Fail-open: any reference that cannot be
 * fetched is skipped, and an empty result means the caller falls back to the
 * ordinary generation path.
 */
export async function loadStyleReferences(
  urls: string[] = HOUSE_STYLE_REFERENCE_URLS,
  /** Send a smaller copy this wide (our own storage only); the full picture is used if that fails. */
  width?: number,
): Promise<StyleReferenceBlob[]> {
  const refs: StyleReferenceBlob[] = [];
  for (const url of urls) {
    try {
      const sized = width ? sizedReferenceUrl(url, width) : url;
      let actualWidth = width;
      let res = await fetch(sized);
      if (!res.ok && sized !== url) { await res.body?.cancel(); res = await fetch(url); actualWidth = undefined; }
      if (!res.ok) throw new Error(`${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      const type = res.headers.get('content-type') || 'image/png';
      const ext = type.includes('webp') ? 'webp' : type.includes('jpeg') ? 'jpg' : 'png';
      refs.push({
        width: actualWidth,
        blob: new Blob([buf], { type }),
        name: `reference-${refs.length + 1}.${ext}`,
      });
    } catch (error) {
      console.warn(`Could not load style reference ${url}: ${error}`);
    }
  }
  return refs;
}

/**
 * Note appended when photographs of a real place are attached alongside the
 * house style references. The style comes from the style covers; the building's
 * shape comes from the photographs.
 */
export const SUBJECT_REFERENCE_NOTE =
  '\n\nSUBJECT REFERENCE: The final attached image(s) are PHOTOGRAPHS of the real place named above. ' +
  'They define the ARCHITECTURE ONLY: overall massing, proportions, number of storeys, roofline, ' +
  'window pattern, materials and setting. Reproduce those shapes faithfully so the place is ' +
  'recognisable. Do NOT copy the photographs literally, and do NOT take their photographic look, ' +
  'colour, lighting or level of detail — the finish must come entirely from the house style ' +
  'reference(s), reduced to the same small number of flat shapes.';

/**
 * Downloads arbitrary reference photographs (e.g. a place's saved photos).
 * Fail-open: anything that cannot be fetched is skipped.
 */
export async function loadReferenceImagesFromUrls(
  urls: string[],
  prefix = 'subject',
): Promise<StyleReferenceBlob[]> {
  const refs: StyleReferenceBlob[] = [];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      const type = res.headers.get('content-type') || 'image/png';
      const ext = type.includes('webp') ? 'webp' : type.includes('jpeg') ? 'jpg' : 'png';
      refs.push({
        blob: new Blob([buf], { type }),
        name: `${prefix}-${refs.length + 1}.${ext}`,
      });
    } catch (error) {
      console.warn(`Could not load reference image ${url}: ${error}`);
    }
  }
  return refs;
}

/**
 * Own look (styleCard.ts `usesOwnLook`): the owner's example pictures are the style itself, whatever
 * it is (graphic, painterly, photographic), so these notes name no house look and no finish.
 */
export const OWN_STYLE_REFERENCE_NOTE =
  '\n\nSTYLE EXAMPLES: The attached example picture(s) ARE the required style for this picture. ' +
  'Match their treatment, simplicity, amount of detail, shape language, use of empty space, ' +
  'background colour handling and finish as closely as possible. ' +
  'Do NOT copy their subjects or compositions: make the new picture described above in that same style. ' +
  'Never show the examples themselves inside the picture, whether as thumbnails, posters, framed pictures, pages or screens.';

/** Place photographs beside an owner's own examples: the place keeps its shape, the finish comes from the examples. */
export const OWN_SUBJECT_REFERENCE_NOTE =
  '\n\nPLACE PHOTOGRAPHS: The final attached image(s) are photographs of the real place named above. ' +
  'They define its SHAPE ONLY: overall massing, proportions, number of storeys, roofline, window pattern and setting. ' +
  'Keep those shapes so the place is recognisable. Do NOT copy the photographs, and do NOT take their look, ' +
  'colour, lighting or level of detail: the finish comes entirely from the style examples.';

/** The notes sent with attached pictures: the owner's own versions for an own-look feed, the house ones otherwise. */
export function referenceNotes(ownLook: boolean, placePhotos: boolean): string {
  return ownLook
    ? `${OWN_STYLE_REFERENCE_NOTE}${placePhotos ? OWN_SUBJECT_REFERENCE_NOTE : ''}`
    : `${STYLE_REFERENCE_NOTE}${placePhotos ? SUBJECT_REFERENCE_NOTE : ''}`;
}

/** Example pictures as data links, for a writer that looks at them (fail-open: a picture that cannot be read is left out). */
export async function referenceDataUrls(refs: StyleReferenceBlob[]): Promise<string[]> {
  const out: string[] = [];
  for (const ref of refs) {
    try {
      const bytes = new Uint8Array(await ref.blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      out.push(`data:${ref.blob.type || 'image/png'};base64,${btoa(bin)}`);
    } catch (error) {
      console.warn(`Could not read style reference ${ref.name}: ${error}`);
    }
  }
  return out;
}
