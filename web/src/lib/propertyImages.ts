/** Display defaults only: never replace a supplied property photo with an illustration. */
export const LOT_PLACEHOLDER_IMAGE = 'https://philview.org/images/lot-placeholder.png';
export const HOUSE_PLACEHOLDER_IMAGE = 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1200&q=80';
export const isLotOnly = (type: string | undefined): boolean => {
  const value = (type ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  return ['lot', 'lotonly', 'residentiallot', 'commerciallot', 'industriallot', 'vacantlot'].includes(value);
};
export function isLegacyHousePlaceholder(url: string): boolean {
  try { const value = new URL(url); return value.hostname === 'images.unsplash.com' && value.pathname === '/photo-1505693416388-ac5ce068fe85'; } catch { return false; }
}
const isLotPlaceholder = (url: string) => url === LOT_PLACEHOLDER_IMAGE || url === '/images/lot-placeholder.png';
export function propertyGalleryImages(type: string, images: readonly string[] = []): string[] {
  return images.map(url => url.trim()).filter(url => url && (!isLotOnly(type) || (!isLegacyHousePlaceholder(url) && !isLotPlaceholder(url))));
}
export function resolvePropertyImage(type: string, image: string | undefined, images: readonly string[] = []): string {
  const primary = image?.trim() ?? '';
  if (primary && !isLotPlaceholder(primary) && (!isLotOnly(type) || !isLegacyHousePlaceholder(primary))) return primary;
  return propertyGalleryImages(type, images)[0] ?? (isLotOnly(type) ? LOT_PLACEHOLDER_IMAGE : HOUSE_PLACEHOLDER_IMAGE);
}
