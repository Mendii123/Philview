/**
 * The one definition of what may be uploaded to Firebase Storage.
 *
 * **The client checks here are a courtesy, not the control.** Anyone holding a valid ID token can
 * call the Storage SDK directly and skip this file entirely, exactly as Android's signup could once
 * skip the web password policy (D2). The control is `storage.rules`, which enforces the same caps
 * server-side; `src/__tests__/storageRules.test.ts` pins that the two agree, because there is no
 * build-time link between a TypeScript constant and a rules file.
 *
 * What this file buys is a decent error message before a large file is pushed over the wire, and a
 * single place to change a limit.
 */

/** Images: property hero shots and gallery entries. Matches the 10MB check this replaced. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/**
 * 3D models. Deliberately generous against measured reality rather than guessed: the entire
 * 217-item furniture catalog is 15.9MB with a single 3.1MB largest entry, and property models run
 * around 7.7MB each. 50MB is bounded while leaving room for a genuinely detailed model.
 */
export const MAX_MODEL_BYTES = 50 * 1024 * 1024;

/** Profile photos, written by the Android app into `users/{uid}/`. */
export const MAX_PROFILE_PHOTO_BYTES = 10 * 1024 * 1024;

/**
 * Accepted model content types.
 *
 * `model/gltf-binary` is the registered type for GLB, but browsers routinely report an empty string
 * or `application/octet-stream` for a `.glb` picked from disk, so both are accepted. That is why
 * the rules cannot lean on content type alone for models and cap size instead -- and why
 * `glbValidation.ts` checking the actual bytes is the real defence for this file type.
 */
export const MODEL_CONTENT_TYPES = ['model/gltf-binary', 'application/octet-stream', ''];

export const formatMegabytes = (bytes: number): string => `${Math.round(bytes / (1024 * 1024))}MB`;

/**
 * The size/type line under a file picker, from the SAME caps `validateUploadFile` and
 * `storage.rules` enforce, so the hint can never promise more than the upload allows (spec §5.3;
 * final review a5). Keyed off the input's own `accept`, which every FileInput already passes.
 */
export function uploadHintFor(accept: string | undefined): string | null {
  const a = (accept ?? '').toLowerCase();
  if (a.includes('.glb') || a.includes('model/')) return `GLB model, up to ${formatMegabytes(MAX_MODEL_BYTES)}`;
  if (a.includes('image/')) return `Image, up to ${formatMegabytes(MAX_IMAGE_BYTES)}`;
  return null;
}

type UploadKind = 'image' | 'model';

/**
 * Returns `null` when the file may be uploaded, otherwise the reason to show the user.
 *
 * Takes the two fields it actually needs rather than a `File`, so it is testable without a DOM and
 * callable from anywhere holding a size and a type.
 */
export const validateUploadFile = (
  file: { size: number; type: string },
  kind: UploadKind,
  label: string
): string | null => {
  if (kind === 'image') {
    if (!file.type.startsWith('image/')) {
      return `Only image files are supported for the ${label}.`;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return `The ${label} is too large. Please upload an image up to ${formatMegabytes(MAX_IMAGE_BYTES)}.`;
    }
    return null;
  }

  if (!MODEL_CONTENT_TYPES.includes(file.type)) {
    return `Only .glb models are supported for the ${label}.`;
  }
  if (file.size > MAX_MODEL_BYTES) {
    return `The ${label} is too large. Please upload a model up to ${formatMegabytes(MAX_MODEL_BYTES)}.`;
  }
  return null;
};
