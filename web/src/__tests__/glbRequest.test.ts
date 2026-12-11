import { describe, it, expect } from 'vitest';
import { glbRequestFor } from '@/lib/buildInteriorLayoutPreviewGlb';
import { withoutDownloadToken } from '@/lib/modelPreview';

/**
 * B87: the Director's interior preview fetches each property's FLOOR model. Those live under
 * `properties/{id}/ar/`, which `storage.rules` restricts to signed-in users, and once the download
 * tokens are removed from the public `properties/{id}` document a tokenless URL can only be read
 * through `/api/glb-proxy?path=` with the Director's ID token. Everything else (furniture models,
 * previews, non-Storage URLs) keeps its existing route.
 */
const BUCKET = 'https://firebasestorage.googleapis.com/v0/b/philview-f38b8.firebasestorage.app/o/';

describe('glbRequestFor', () => {
  it('a protected AR model goes through the authenticated path mode, token or not', () => {
    for (const suffix of ['?alt=media', '?alt=media&token=abc-123']) {
      const req = glbRequestFor(`${BUCKET}properties%2Fp1%2Far%2Ffloor_3.glb${suffix}`);
      expect(req).toEqual({
        url: `/api/glb-proxy?path=${encodeURIComponent('properties/p1/ar/floor_3.glb')}`,
        authenticated: true,
      });
    }
  });

  it('a furniture or preview model keeps the public url mode', () => {
    const furniture = `${BUCKET}furniture%2Fchair.glb?alt=media&token=t`;
    expect(glbRequestFor(furniture)).toEqual({
      url: `/api/glb-proxy?url=${encodeURIComponent(furniture)}`,
      authenticated: false,
    });
    const preview = `${BUCKET}properties%2Fp1%2Fpreview%2Fwhole.glb?alt=media&token=t`;
    expect(glbRequestFor(preview).authenticated).toBe(false);
  });

  it('a non-Storage URL passes through untouched', () => {
    expect(glbRequestFor('/fixtures/room.glb')).toEqual({ url: '/fixtures/room.glb', authenticated: false });
  });
});

describe('withoutDownloadToken', () => {
  it('drops the token and keeps alt=media, so the URL still names the object', () => {
    expect(withoutDownloadToken(`${BUCKET}properties%2Fp1%2Far%2Fwhole.glb?alt=media&token=abc-123`)).toBe(
      `${BUCKET}properties%2Fp1%2Far%2Fwhole.glb?alt=media`
    );
  });

  it('leaves a URL with no token, and a non-URL, unchanged', () => {
    expect(withoutDownloadToken(`${BUCKET}x.glb?alt=media`)).toBe(`${BUCKET}x.glb?alt=media`);
    expect(withoutDownloadToken('')).toBe('');
    expect(withoutDownloadToken('not a url')).toBe('not a url');
  });
});
