/**
 * Which 3D model a given viewer is served, and how the public one is built.
 *
 * ## The problem this solves, stated honestly
 *
 * **A 3D model that a browser renders has been delivered to that browser.** There is no arrangement
 * of headers, proxies or tokens that changes this: `<model-viewer>` needs the geometry in order to
 * draw it, so anyone willing to open devtools can save whatever the page loaded. Treating this as
 * solvable is how projects end up shipping obfuscation and calling it protection.
 *
 * So the goal is not "nobody can download it". The goal is **"what an anonymous visitor can
 * download is not worth stealing"** -- a decimated, texture-reduced, metadata-stripped model that
 * shows the massing and the layout but is useless as a production asset.
 *
 * ## What this module does and does NOT protect against, as of 2026-09-21
 *
 * **Closes:** the site itself handing a full-fidelity model to every anonymous visitor. Before this,
 * `philview.org/properties/{id}` streamed the complete 1.5 MB `whole.glb` to anyone who clicked the
 * 3D tab, logged out.
 *
 * **Does NOT close, and this is deliberate rather than overlooked:**
 *
 * 1. `storage.rules` still has `allow read: if true` on `properties/{id}/{allPaths=**}`, so the full
 *    model is fetchable by direct URL with no credentials at all. Verified by `curl` -- 200,
 *    1,572,900 bytes, no session, no referer.
 * 2. The full model's Firebase **download token** is published inside `properties/{id}`, which is
 *    itself publicly readable (`firestore.rules`). A `?token=` URL **bypasses Storage rules
 *    entirely**, so tightening the rule does nothing to anyone who already has that URL.
 *
 * **Both doors have to close together, and closing either alone achieves nothing.** The remaining
 * sequence is: stop publishing the full URL in the public document, rotate the download tokens on
 * the existing `ar/*.glb` objects (which changes their URLs), then restrict the rule. That last
 * step is cross-platform -- Android reads the model URL straight out of the same public document
 * and fetches Storage directly, so it needs an authenticated way to resolve the real model first.
 *
 * **Do not describe this module as securing the models.** It reduces what leaks by default.
 */

/**
 * Fraction of triangles the public preview keeps.
 *
 * 0.25 is chosen to stay recognisable at the size `<model-viewer>` renders it on a property page
 * while being visibly unusable as a source asset. Lower values start destroying rooflines, which
 * matters because the preview is still a sales tool -- a model that misrepresents the house is
 * worse than no model.
 */
export const PREVIEW_SIMPLIFY_RATIO = 0.25;

/** Error tolerance for the simplifier, as a fraction of the model's bounding box. */
export const PREVIEW_SIMPLIFY_ERROR = 0.001;

/**
 * Longest edge of any texture in the preview, in pixels.
 *
 * **Texture resolution is what actually makes a stolen model valuable**, more than triangle count --
 * geometry can be re-simplified or re-modelled, but authored 2K material maps cannot be recovered
 * from a 512 px copy. This is the single most effective line in the file.
 */
export const PREVIEW_TEXTURE_MAX_PX = 512;

/**
 * Where a property's public preview lives in Storage, relative to `properties/{id}/`.
 *
 * **Its own folder, not beside the full model in `ar/`.** That separation is what lets a later
 * `storage.rules` change restrict `ar/**` to signed-in readers while leaving the preview world
 * readable, with no file migration -- see the sequence in this file's header.
 */
export const PREVIEW_STORAGE_PATH = 'preview/whole-preview.glb';

/** Firestore field on `properties/{id}` holding the public preview's download URL. */
export const PREVIEW_URL_FIELD = 'previewModelUrl';

export interface ModelUrlChoice {
  /** `properties/{id}.previewModelUrl`, if a preview has been generated. */
  previewModelUrl?: string | null;
  /** The full-fidelity model, from `modelUrl` / `glbUrl` / `arModelUrl`. */
  fullModelUrl?: string | null;
  /** Whether a real account is viewing. Anonymous visitors get the preview. */
  isSignedIn: boolean;
}

export interface SelectedModel {
  url: string;
  /** `true` when the viewer is being shown the reduced model, which the UI must disclose. */
  isPreview: boolean;
}

/**
 * Pick the model URL for a viewer, or `null` when there is nothing to show.
 *
 * **An anonymous visitor NEVER gets the full model when a preview exists.** The fallback when no
 * preview has been generated yet is deliberately the full model rather than nothing: a property
 * whose preview has not been built should still show its 3D tab, because the alternative is that
 * generating previews becomes a prerequisite for the feature working at all and a half-migrated
 * catalogue looks broken. That fallback is the reason this is a *reduction* in exposure rather than
 * a guarantee, and it disappears once every property has a preview.
 *
 * A signed-in viewer gets the full model, which is the existing behaviour and what the AR and
 * customer-facing flows have always assumed.
 */
export function selectPropertyModelUrl({
  previewModelUrl,
  fullModelUrl,
  isSignedIn,
}: ModelUrlChoice): SelectedModel | null {
  const preview = previewModelUrl?.trim() || '';
  const full = fullModelUrl?.trim() || '';

  if (isSignedIn) {
    // Signed in: the real model, falling back to the preview rather than showing nothing.
    if (full) return { url: full, isPreview: false };
    return preview ? { url: preview, isPreview: true } : null;
  }

  if (preview) return { url: preview, isPreview: true };
  return full ? { url: full, isPreview: false } : null;
}

/**
 * The Storage OBJECT PATH inside a Firebase download URL, with the download token discarded.
 *
 * **This is the hinge of B87's second door.** The token that makes a Storage URL work without any
 * session is published inside the publicly-readable `properties/{id}` document, and it bypasses
 * `storage.rules` entirely -- so closing the rules door alone changes nothing. The token can only
 * leave that document once every client can resolve the model some other way, and "some other way"
 * is this: take the path out of the URL, throw the credential away, and ask `/api/glb-proxy` for
 * the path with a verified ID token instead.
 *
 * Doing it by PARSING the existing URL rather than by adding a `modelPath` field is deliberate --
 * it needs no data migration and no write to production, so web stops depending on the token
 * before anything about the document changes. When the token is finally rotated out, nothing on
 * this side has to move.
 *
 * Returns `null` for anything that is not a Firebase Storage download URL, including a `gs://` URI
 * (callers already normalise those through `normalizeStorageUrl`) -- a caller must treat `null` as
 * "not proxiable by path", never as an empty path.
 */
export function storageObjectPathFromUrl(rawUrl: string | null | undefined): string | null {
  const raw = rawUrl?.trim() || '';
  if (!raw) return null;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.toLowerCase();
  if (host !== 'firebasestorage.googleapis.com' && host !== 'storage.googleapis.com') return null;

  // .../v0/b/{bucket}/o/{percent-encoded object path}
  const marker = '/o/';
  const at = parsed.pathname.indexOf(marker);
  if (at < 0) return null;

  const encoded = parsed.pathname.slice(at + marker.length);
  if (!encoded) return null;

  let path: string;
  try {
    path = decodeURIComponent(encoded);
  } catch {
    return null;
  }

  // A path that climbs is never legitimate here and would be handed straight to the bucket.
  if (!path || path.includes('..') || path.startsWith('/')) return null;
  return path;
}

/**
 * Whether an object path is one of the full-fidelity AR models -- the thing B87 is about.
 *
 * Kept as a path test rather than a property-id test because `arModels` may carry several keys
 * (`whole`, `floor_1`..`floor_3` exist in production today) and a new one must be covered the day
 * it is uploaded, not the day someone remembers to widen a list.
 */
/**
 * A Storage download URL with its `token` removed (B87). A tokenless URL still names the object --
 * which is all web (`storageObjectPathFromUrl` -> `/api/glb-proxy?path=`) and Android
 * (`ModelSource.storageObjectPath` -> the Storage SDK) use it for -- but it no longer bypasses
 * `storage.rules`, so publishing it in the public `properties/{id}` document hands out nothing.
 * Anything that is not a URL comes back unchanged.
 */
export function withoutDownloadToken(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  if (!parsed.searchParams.has('token')) return rawUrl;
  parsed.searchParams.delete('token');
  return parsed.toString();
}

export function isProtectedModelPath(path: string | null | undefined): boolean {
  const p = path?.trim() || '';
  return /^properties\/[^/]+\/ar\/[^/]+$/.test(p);
}
