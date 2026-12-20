/**
 * A smaller copy of a picture held in our own storage (same picture, scaled to `width`, shape kept).
 * Any other link is returned unchanged, so source photos and outside pictures are never touched.
 */
export function sizedImageUrl(url: string, width: number): string {
  const marker = '/storage/v1/object/public/';
  if (!url.includes(marker)) return url;
  return `${url.replace(marker, '/storage/v1/render/image/public/').split('?')[0]}?width=${width}&resize=contain`;
}
