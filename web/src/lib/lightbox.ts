/**
 * Index arithmetic for the property photo lightbox (web `ImageLightbox`, Android
 * `PhotoLightbox` in PropertyDetailScreen.kt). Wraps at both ends so the arrows never dead-end.
 */
/**
 * The largest size, keeping the photo's proportions, that fits the box -- scaling a small photo UP
 * as well as a large one down, so "enlarge" means enlarge. Unknown dimensions fall back to the box.
 */
export function fitLightboxPhoto(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  if (naturalWidth <= 0 || naturalHeight <= 0) return { width: maxWidth, height: maxHeight };
  const scale = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight);
  return { width: Math.round(naturalWidth * scale), height: Math.round(naturalHeight * scale) };
}

export function stepLightboxIndex(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}
