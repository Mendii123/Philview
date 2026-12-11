import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PREVIEW_SIMPLIFY_RATIO,
  PREVIEW_STORAGE_PATH,
  PREVIEW_TEXTURE_MAX_PX,
  PREVIEW_URL_FIELD,
  selectPropertyModelUrl,
  storageObjectPathFromUrl,
  isProtectedModelPath,
} from '@/lib/modelPreview';

/**
 * The invariant worth pinning is **"an anonymous visitor is never handed the full model when a
 * preview exists"**. Everything else here is supporting detail.
 */
describe('selectPropertyModelUrl', () => {
  const FULL = 'https://firebasestorage.googleapis.com/o/properties%2Fx%2Far%2Fwhole.glb?token=abc';
  const PREVIEW = 'https://firebasestorage.googleapis.com/o/properties%2Fx%2Fpreview%2Fwhole-preview.glb?token=def';

  it('serves the PREVIEW to an anonymous visitor when one exists', () => {
    const chosen = selectPropertyModelUrl({
      previewModelUrl: PREVIEW,
      fullModelUrl: FULL,
      isSignedIn: false,
    });
    expect(chosen).toEqual({ url: PREVIEW, isPreview: true });
  });

  it('never returns the full model to an anonymous visitor while a preview exists', () => {
    // Control: the same inputs signed in DO return the full model, so this assertion is
    // discriminating rather than trivially true.
    const anon = selectPropertyModelUrl({
      previewModelUrl: PREVIEW,
      fullModelUrl: FULL,
      isSignedIn: false,
    });
    const signedIn = selectPropertyModelUrl({
      previewModelUrl: PREVIEW,
      fullModelUrl: FULL,
      isSignedIn: true,
    });
    expect(anon?.url).not.toBe(FULL);
    expect(signedIn?.url).toBe(FULL);
  });

  it('serves the full model to a signed-in viewer', () => {
    expect(
      selectPropertyModelUrl({ previewModelUrl: PREVIEW, fullModelUrl: FULL, isSignedIn: true })
    ).toEqual({ url: FULL, isPreview: false });
  });

  it('falls back to the full model for an anonymous visitor when NO preview exists', () => {
    // Documented, deliberate exposure: a half-migrated catalogue still shows its 3D tab.
    expect(
      selectPropertyModelUrl({ previewModelUrl: null, fullModelUrl: FULL, isSignedIn: false })
    ).toEqual({ url: FULL, isPreview: false });
  });

  it('falls back to the preview for a signed-in viewer when there is no full model', () => {
    expect(
      selectPropertyModelUrl({ previewModelUrl: PREVIEW, fullModelUrl: '', isSignedIn: true })
    ).toEqual({ url: PREVIEW, isPreview: true });
  });

  it('returns null when neither exists, so the 3D tab can be hidden', () => {
    expect(
      selectPropertyModelUrl({ previewModelUrl: '', fullModelUrl: undefined, isSignedIn: false })
    ).toBeNull();
    expect(
      selectPropertyModelUrl({ previewModelUrl: null, fullModelUrl: null, isSignedIn: true })
    ).toBeNull();
  });

  it('treats a whitespace-only url as absent rather than rendering a blank viewer', () => {
    expect(
      selectPropertyModelUrl({ previewModelUrl: '   ', fullModelUrl: FULL, isSignedIn: false })
    ).toEqual({ url: FULL, isPreview: false });
  });
});

/**
 * `scripts/build-model-previews.js` is plain Node and cannot import the TypeScript, so it parses
 * these constants out of the source text -- the same arrangement `uploadLimits.ts` has with
 * `storage.rules` and `planOverlay.test.ts` has with `build-plan-overlay.js`.
 *
 * **There is no build-time link, so this test IS the link.** If the script's parser stops finding a
 * constant it exits rather than silently using a default, but nothing would catch the constants
 * being *renamed* here, which is what this pins.
 */
describe('the preview constants the build script parses', () => {
  const script = readFileSync(join(process.cwd(), 'scripts', 'build-model-previews.js'), 'utf8');

  it('keeps the names the script greps for', () => {
    for (const name of [
      'PREVIEW_SIMPLIFY_RATIO',
      'PREVIEW_SIMPLIFY_ERROR',
      'PREVIEW_TEXTURE_MAX_PX',
      'PREVIEW_STORAGE_PATH',
      'PREVIEW_URL_FIELD',
    ]) {
      expect(script).toContain(name);
    }
  });

  it('is dry-run by default, like every other script that touches live customer records', () => {
    // fix-property-types.js set this convention: --apply is REQUIRED, the reverse of seed:*.
    expect(script).toMatch(/--apply/);
    expect(script).toMatch(/dry[- ]?run/i);
  });

  it('writes the preview to its own folder, never beside the full model in ar/', () => {
    // The separation is what lets a later storage.rules change restrict ar/** with no migration.
    expect(PREVIEW_STORAGE_PATH.startsWith('preview/')).toBe(true);
    expect(PREVIEW_STORAGE_PATH).not.toContain('ar/');
  });

  it('keeps the reduction meaningful', () => {
    expect(PREVIEW_SIMPLIFY_RATIO).toBeGreaterThan(0);
    expect(PREVIEW_SIMPLIFY_RATIO).toBeLessThan(1);
    expect(PREVIEW_TEXTURE_MAX_PX).toBeLessThanOrEqual(1024);
    expect(PREVIEW_URL_FIELD).toBe('previewModelUrl');
  });
});

describe('storageObjectPathFromUrl', () => {
  const REAL =
    'https://firebasestorage.googleapis.com/v0/b/philview-f38b8.firebasestorage.app/o/' +
    'properties%2FtCBn5FndsBBDWnAnb2MM%2Far%2Fwhole.glb?alt=media&token=444f46bb-e5c2-465d-b307-04bcfe0f6a3d';

  it('returns the object path and DISCARDS the download token', () => {
    const path = storageObjectPathFromUrl(REAL);
    expect(path).toBe('properties/tCBn5FndsBBDWnAnb2MM/ar/whole.glb');
    // The whole point: the credential must not survive into what we send back to the server.
    expect(path).not.toContain('token');
    expect(path).not.toContain('444f46bb');
  });

  it('handles storage.googleapis.com as well as the firebasestorage host', () => {
    expect(
      storageObjectPathFromUrl(
        'https://storage.googleapis.com/v0/b/bucket/o/properties%2Fx%2Far%2Ffloor_1.glb?alt=media'
      )
    ).toBe('properties/x/ar/floor_1.glb');
  });

  it('returns null rather than an empty path for anything it cannot parse', () => {
    // A caller must treat null as "not proxiable by path"; an empty string would be handed to the
    // bucket as a path and is the kind of value that turns into a confusing 404 far from here.
    for (const bad of [
      '',
      '   ',
      null,
      undefined,
      'not a url',
      'gs://bucket/properties/x/ar/whole.glb',
      'http://firebasestorage.googleapis.com/v0/b/b/o/x', // http, not https
      'https://evil.example.com/v0/b/b/o/properties%2Fx%2Far%2Fwhole.glb',
      'https://firebasestorage.googleapis.com/v0/b/bucket/properties/x', // no /o/ segment
    ]) {
      expect(storageObjectPathFromUrl(bad as string | null | undefined)).toBeNull();
    }
  });

  it('refuses a path that climbs out of the bucket root', () => {
    expect(
      storageObjectPathFromUrl(
        'https://firebasestorage.googleapis.com/v0/b/b/o/..%2F..%2Fsecret.glb?alt=media'
      )
    ).toBeNull();
  });
});

describe('isProtectedModelPath', () => {
  it('matches every AR model under a property, whatever the key is called', () => {
    // `whole` plus `floor_1..3` exist in production; a new key must be covered the day it is
    // uploaded rather than the day someone remembers to widen a list.
    for (const key of ['whole', 'floor_1', 'floor_2', 'floor_3', 'something_new']) {
      expect(isProtectedModelPath(`properties/abc123/ar/${key}.glb`)).toBe(true);
    }
  });

  it('does not match the public siblings', () => {
    for (const path of [
      'properties/abc123/image.png',
      'properties/abc123/gallery/0.jpg',
      'properties/abc123/preview/whole-preview.glb',
    ]) {
      expect(isProtectedModelPath(path)).toBe(false);
    }
  });

  it('does not match another user private folder', () => {
    // This is the assertion that matters for the route: `?path=` is reachable by any signed-in
    // caller, so without a shape test a valid session would read ANY object in the bucket --
    // including `users/{uid}/`, which storage.rules restricts to its owner.
    expect(isProtectedModelPath('users/someoneElse/profile.png')).toBe(false);
    expect(isProtectedModelPath('properties/abc/ar/nested/deep.glb')).toBe(false);
    expect(isProtectedModelPath('')).toBe(false);
    expect(isProtectedModelPath(null)).toBe(false);
  });
});
