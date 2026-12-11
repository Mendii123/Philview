/**
 * Photo search uploads (photo search v2, 2026-11-10). A modern phone photo is often over the route's
 * 5 MB cap and was simply refused, so the widget now shrinks it in the browser instead: the longest side
 * to PHOTO_UPLOAD_MAX_SIDE, re-encoded as JPEG on white (a transparent PNG would otherwise turn black).
 * `createImageBitmap` with `imageOrientation: 'from-image'` applies the EXIF rotation, so a portrait shot
 * arrives upright, which the old /embed model never did on its own.
 */
export const PHOTO_UPLOAD_MAX_BYTES = 5 * 1024 * 1024; // the route's cap
/** A file larger than this is refused before decoding (no phone photo comes close). */
export const PHOTO_PICK_MAX_BYTES = 40 * 1024 * 1024;
export const PHOTO_UPLOAD_MAX_SIDE = 1600;

/** Width and height scaled down to fit `maxSide`, never up. */
export function fitWithin(width: number, height: number, maxSide = PHOTO_UPLOAD_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The image to upload: the shrunk, upright JPEG; or, if the browser cannot decode or encode it, the
 * original when it fits under the route's cap; else null (the caller says the image is too large).
 */
export async function prepareImageUpload(file: File): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (blob && blob.size <= PHOTO_UPLOAD_MAX_BYTES) return blob;
  } catch (error) {
    console.warn('Could not shrink the photo in the browser; sending it as it is', error);
  }
  return file.size <= PHOTO_UPLOAD_MAX_BYTES ? file : null;
}
