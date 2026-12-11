import { HOUSE_PLACEHOLDER_IMAGE, LOT_PLACEHOLDER_IMAGE, isLegacyHousePlaceholder, propertyGalleryImages, resolvePropertyImage } from './propertyImages';

type PropertyPhotos = { type: string; image: string; images?: readonly string[] };

export function isPropertyPhotoPlaceholder(image: string): boolean {
  return image === HOUSE_PLACEHOLDER_IMAGE || isLegacyHousePlaceholder(image)
    || image === LOT_PLACEHOLDER_IMAGE || image === '/images/lot-placeholder.png';
}

/** Unlink every display reference to a removed photo, including a gallery photo used as the cover. */
export function removePropertyPhoto(property: PropertyPhotos, url: string): { image: string; images: string[] } {
  const images = (property.images ?? []).filter(image => image !== url);
  return { image: resolvePropertyImage(property.type, property.image === url ? '' : property.image, images), images };
}

/** Always write images, even when empty, so the final removal clears the saved gallery. */
export function propertyPhotoEdits(property: PropertyPhotos, additions: readonly string[] = []): { image: string; images: string[] } {
  const images = [...new Set(propertyGalleryImages(property.type, [...(property.images ?? []), ...additions]))];
  return { image: resolvePropertyImage(property.type, isPropertyPhotoPlaceholder(property.image) ? '' : property.image, images), images };
}
