import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

// ── Mocks must be registered before the route is imported ────────────────────
// Q37 added a rate-limit check to this route, which pulls in firebase-admin. Without these mocks
// `initializeApp()` spends ~5s hunting for default credentials before failing, so every test in
// this file times out. The mock shape matches `image-search-route.test.ts`, the sibling that
// already had to solve this.
const { mockRateLimitEnforce } = vi.hoisted(() => ({
  mockRateLimitEnforce: { value: true },
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi
    .fn()
    .mockResolvedValue({ limited: false, count: 1, limit: 20, retryAfterSeconds: 60 }),
  getClientIp: vi.fn(() => '127.0.0.1'),
  get RATE_LIMIT_ENFORCE() {
    return mockRateLimitEnforce.value;
  },
}));

import { GET } from '@/app/api/glb-proxy/route';

const VALID_STORAGE_URL = 'https://firebasestorage.googleapis.com/v0/b/bucket/o/model.glb';
const VALID_GCS_URL = 'https://storage.googleapis.com/bucket/model.glb';

const makeReq = (url?: string) =>
  new NextRequest(
    url
      ? `http://localhost/api/glb-proxy?url=${encodeURIComponent(url)}`
      : 'http://localhost/api/glb-proxy'
  );

/**
 * Builds a structurally valid GLB (Q40).
 *
 * Before Q40 the route never looked at the body, so these fixtures could be any few bytes and the
 * tests still passed. They cannot now, and that is the point — but it is worth recording that the
 * old "valid" fixture was `[0x47, 0x4c, 0x54, 0x46]`, commented `"glTF" magic bytes`, which is
 * **"GLTF"**. The real magic is lowercase-g (`0x67`). Nothing checked it, so nothing caught it.
 */
const makeGlb = (
  totalBytes = 32,
  opts: { declaredLength?: number; version?: number; magic?: number } = {}
) => {
  const size = Math.max(totalBytes, 12);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, opts.magic ?? 0x46546c67, true);
  view.setUint32(4, opts.version ?? 2, true);
  view.setUint32(8, opts.declaredLength ?? size, true);
  return bytes;
};

/** A GLB response with a matching Content-Length, which is what Storage actually sends. */
const glbResponse = (bytes = makeGlb(), init: ResponseInit = {}) =>
  new Response(bytes, {
    status: 200,
    ...init,
    headers: {
      'content-type': 'model/gltf-binary',
      'content-length': String(bytes.byteLength),
      ...(init.headers as Record<string, string> | undefined),
    },
  });

describe('GET /api/glb-proxy — request validation', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns 400 when the url query param is absent', async () => {
    const res = await GET(makeReq());
    expect(res.status).toBe(400);
  });

  it('returns 400 for a malformed URL string', async () => {
    const res = await GET(makeReq('not-a-url'));
    expect(res.status).toBe(400);
  });

  it('returns 403 for a non-allowlisted host', async () => {
    const res = await GET(makeReq('https://evil.com/file.glb'));
    expect(res.status).toBe(403);
  });

  it('returns 403 for an HTTP (non-HTTPS) Firebase Storage URL', async () => {
    const res = await GET(makeReq('http://firebasestorage.googleapis.com/v0/b/bucket/o/file.glb'));
    expect(res.status).toBe(403);
  });

  it('accepts storage.googleapis.com as an allowed host', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      glbResponse()
    );
    const res = await GET(makeReq(VALID_GCS_URL));
    expect(res.status).toBe(200);
  });
});

describe('GET /api/glb-proxy — rate limiting (Q37)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    mockRateLimitEnforce.value = true;
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    const { checkRateLimit } = await import('@/lib/rateLimit');
    vi.mocked(checkRateLimit).mockResolvedValue({
      limited: false,
      count: 1,
      limit: 20,
      retryAfterSeconds: 60,
    });
    mockRateLimitEnforce.value = true;
  });

  it('returns 429 with Retry-After when the caller is over the limit', async () => {
    const { checkRateLimit } = await import('@/lib/rateLimit');
    vi.mocked(checkRateLimit).mockResolvedValueOnce({
      limited: true,
      count: 21,
      limit: 20,
      retryAfterSeconds: 42,
    });

    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('42');
    // The upstream must never be contacted once the caller is limited -- otherwise the rate limit
    // caps what we return while still paying the bandwidth, which is the thing Q37 is about.
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does NOT block when the limiter reports over-limit but enforcement is off', async () => {
    const { checkRateLimit } = await import('@/lib/rateLimit');
    vi.mocked(checkRateLimit).mockResolvedValueOnce({
      limited: true,
      count: 21,
      limit: 20,
      retryAfterSeconds: 42,
    });
    mockRateLimitEnforce.value = false;
    vi.mocked(fetch).mockResolvedValueOnce(
      glbResponse()
    );

    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(200);
  });

  // The single most important property of putting a limiter in front of asset loading: if the
  // limiter itself is broken, models must still load. `checkRateLimit` fails open internally, and
  // this pins that the route honours that rather than treating an error as "limited".
  it('serves normally when the limiter fails open', async () => {
    const { checkRateLimit } = await import('@/lib/rateLimit');
    vi.mocked(checkRateLimit).mockResolvedValueOnce({
      limited: false,
      count: 0,
      limit: 20,
      retryAfterSeconds: 60,
    });
    vi.mocked(fetch).mockResolvedValueOnce(
      glbResponse()
    );

    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(200);
  });

  it('rejects a forbidden host before spending a rate-limit slot', async () => {
    const { checkRateLimit } = await import('@/lib/rateLimit');
    vi.mocked(checkRateLimit).mockClear();
    const res = await GET(makeReq('https://evil.com/file.glb'));
    expect(res.status).toBe(403);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });
});

describe('GET /api/glb-proxy — upstream errors', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('forwards a 404 upstream status', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 404 }));
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(404);
  });

  it('forwards a non-ok upstream status with no body', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 500 }));
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(500);
  });
});

describe('GET /api/glb-proxy — size guard', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns 413 when the declared Content-Length exceeds the limit', async () => {
    // Provide a real body so the browser/Node does not strip the Content-Length header.
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-length': String(200 * 1024 * 1024) },
      })
    );
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(413);
  });

  it('passes through a valid small response and preserves content-type', async () => {
    const body = makeGlb(4096);
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(body, {
        status: 200,
        headers: {
          'content-type': 'model/gltf-binary',
          'content-length': String(body.byteLength),
        },
      })
    );
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('model/gltf-binary');
    const buf = await res.arrayBuffer();
    // The whole body still arrives: Q40 buffers only the 12-byte header and re-emits it ahead of
    // the remainder, so nothing is consumed or lost by the check.
    expect(buf.byteLength).toBe(4096);
    expect(new Uint8Array(buf.slice(0, 4))).toEqual(new Uint8Array([0x67, 0x6c, 0x54, 0x46]));
  });

  it('defaults content-type to model/gltf-binary when upstream omits it', async () => {
    // Body must be a real GLB since Q40, but the point of this test is the ABSENT content-type,
    // so it is built without the helper's default header rather than with it.
    const bytes = makeGlb();
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(bytes, {
        status: 200,
        headers: { 'content-length': String(bytes.byteLength) },
      })
    );
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.headers.get('content-type')).toBe('model/gltf-binary');
  });

  it('sets Cache-Control on successful responses', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      glbResponse()
    );
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
  });

  it('re-checks the FINAL url after redirects and refuses one that left the allowlist (Q37)', async () => {
    // `fetch` follows redirects, so the host validated up front is not necessarily the host that
    // answered. Here an allowlisted URL is requested but an internal address responds -- the shape
    // of an SSRF exfiltration. `Response.url` is read-only, so it is defined explicitly.
    const redirected = new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'content-type': 'model/gltf-binary' },
    });
    Object.defineProperty(redirected, 'url', { value: 'http://169.254.169.254/latest/meta-data/' });
    vi.mocked(fetch).mockResolvedValueOnce(redirected);

    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(403);
  });

  it('still serves a response whose final url stayed on the allowlist (Q37)', async () => {
    // The guard must not break the legitimate case: Google Storage may redirect between the two
    // allowlisted hosts, and refusing that would break model loading to close a narrow path.
    const redirected = glbResponse();
    Object.defineProperty(redirected, 'url', { value: VALID_GCS_URL });
    vi.mocked(fetch).mockResolvedValueOnce(redirected);

    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(200);
  });

  it('aborts the stream when actual bytes exceed the limit without a Content-Length header', async () => {
    const MAX_BYTES = 100 * 1024 * 1024;
    // Single chunk that exceeds the limit; no Content-Length header supplied. Since Q40 the header
    // must be a real GLB or the route rejects it up front for the wrong reason -- and with no
    // Content-Length the size is unknown at header time, so only the streaming cap can catch this.
    const oversized = makeGlb(MAX_BYTES + 1, { declaredLength: 12 });
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(oversized);
        controller.close();
      },
    });
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { 'content-type': 'model/gltf-binary' },
      })
    );
    const res = await GET(makeReq(VALID_STORAGE_URL));
    // HTTP headers are already sent (status 200); the body stream itself errors.
    expect(res.status).toBe(200);
    await expect(res.arrayBuffer()).rejects.toThrow();
  }, 15000);
});

// ── Q40 ──────────────────────────────────────────────────────────────────────
// Everything above validates transport. None of it checked that the bytes are a model, so an
// upstream 200 serving an HTML error page was proxied through as a GLB. Android has rejected that
// on arrival since `79f0e8b`; these pin the same rules on the web side.
describe('GET /api/glb-proxy — content validation (Q40)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // `Uint8Array<ArrayBuffer>`, not a bare `Uint8Array`: the bare form widens to
  // `Uint8Array<ArrayBufferLike>`, which includes `SharedArrayBuffer` and so is not a `BodyInit`.
  const upstreamBody = (bytes: Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) =>
    new Response(bytes, {
      status: 200,
      headers: { 'content-length': String(bytes.byteLength), ...headers },
    });

  // The failure the row was actually filed for.
  it('rejects an HTML error page served with HTTP 200', async () => {
    const html = new TextEncoder().encode(
      '<!DOCTYPE html><html><body>NoSuchKey: the specified key does not exist.</body></html>'
    );
    vi.mocked(fetch).mockResolvedValueOnce(upstreamBody(html, { 'content-type': 'text/html' }));

    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(502);
    expect(await res.text()).toBe('Upstream response is not a GLB');
  });

  it('rejects a body whose magic is not glTF, even with a model content-type', async () => {
    // A lying content-type must not buy passage -- the bytes decide.
    vi.mocked(fetch).mockResolvedValueOnce(
      upstreamBody(makeGlb(64, { magic: 0x4654474c }), { 'content-type': 'model/gltf-binary' })
    );
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(502);
  });

  it('rejects glTF version 1', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(upstreamBody(makeGlb(64, { version: 1 })));
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(502);
  });

  it('rejects a body too short to hold a header', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(upstreamBody(new Uint8Array([0x67, 0x6c, 0x54])));
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(502);
  });

  it('rejects a header declaring more bytes than the body actually has (truncated transfer)', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      upstreamBody(makeGlb(64, { declaredLength: 5_000_000 }))
    );
    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(502);
  });

  it('accepts a valid GLB delivered across several small chunks', async () => {
    // The header does not necessarily arrive in one read, and reading "the first chunk" rather than
    // "the first 12 bytes" would reject a perfectly good model that happened to be split.
    const bytes = makeGlb(64);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.byteLength; i += 5) {
          controller.enqueue(bytes.subarray(i, Math.min(i + 5, bytes.byteLength)));
        }
        controller.close();
      },
    });
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { 'content-length': String(bytes.byteLength) },
      })
    );

    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(200);
    const buf = await res.arrayBuffer();
    expect(buf.byteLength).toBe(bytes.byteLength);
  });

  it('accepts a valid GLB when upstream sends no Content-Length at all', async () => {
    // Size unknown at header time, so the two length checks are skipped rather than guessed --
    // magic and version still apply, and the streaming cap still backstops the size.
    const bytes = makeGlb(64, { declaredLength: 64 });
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    vi.mocked(fetch).mockResolvedValueOnce(new Response(stream, { status: 200 }));

    const res = await GET(makeReq(VALID_STORAGE_URL));
    expect(res.status).toBe(200);
  });

  it('never logs the url when rejecting — a signed Storage link carries its credential', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const signed = `${VALID_STORAGE_URL}?X-Goog-Signature=deadbeefsecret`;
    vi.mocked(fetch).mockResolvedValueOnce(
      upstreamBody(new TextEncoder().encode('<!DOCTYPE html>not a model at all'))
    );

    await GET(makeReq(signed));

    expect(warn).toHaveBeenCalled();
    const logged = warn.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).not.toContain('deadbeefsecret');
    expect(logged).not.toContain('firebasestorage.googleapis.com');
    expect(logged).toContain('not a GLB');
    warn.mockRestore();
  });
});
