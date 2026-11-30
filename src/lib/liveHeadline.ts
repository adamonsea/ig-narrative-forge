/** The headline readers actually see: the written story's first slide, falling back to the stored title. */
export function liveHeadline(story: {
  title?: string | null;
  headline?: string | null;
  slides?: Array<{ slide_number?: number | null; content?: string | null }> | null;
}): string {
  const slides = story.slides ?? [];
  const first = slides.find((s) => s.slide_number === 1) ?? (slides.length && slides[0]?.slide_number == null ? slides[0] : undefined);
  const text = (first?.content ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[*_#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text || story.title || story.headline || 'Untitled';
}
