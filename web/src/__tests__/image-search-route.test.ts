import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Hoist stable mock refs so vi.mock factories can close over them ──────────
const { mockRateLimitEnforce, mockEmbeddingDocs } = vi.hoisted(() => ({
  mockRateLimitEnforce: { value: false },
  mockEmbeddingDocs: { value: [] as Array<{ id: string; data: () => Record<string, unknown> }> },
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: (name: string) => ({
      get: async () => ({ docs: name === 'propertyEmbeddings' ? mockEmbeddingDocs.value : [] }),
    }),
  })),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
}));

vi.mock('@/lib/firebaseClient', () => ({
  db: {},
}));

vi.mock('@/lib/properties', () => ({
  fetchProperties: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ limited: false, count: 1, limit: 10, retryAfterSeconds: 60 }),
  getClientIp: vi.fn(() => '127.0.0.1'),
  get RATE_LIMIT_ENFORCE() {
    return mockRateLimitEnforce.value;
  },
}));

// ── Import route AFTER mocks are registered ──────────────────────────────────
import { POST } from '@/app/api/image-search/route';

const makeImageRequest = () => {
  const formData = new FormData();
  formData.append('image', new File([new Uint8Array([1, 2, 3])], 'test.jpg', { type: 'image/jpeg' }));
  return new Request('http://localhost/api/image-search', {
    method: 'POST',
    body: formData,
  });
};

describe('POST /api/image-search — rate limiting (C25)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: [0.1, 0.2, 0.3] }),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    mockRateLimitEnforce.value = false;
  });

  it('checks the rate limit and still returns a normal response when limited (log-only)', async () => {
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({ limited: true, count: 11, limit: 10, retryAfterSeconds: 20 });

    const res = await POST(makeImageRequest() as never);

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ route: 'image-search', limit: 10, windowSeconds: 60, identity: 'ip:127.0.0.1' })
    );
    expect(res.status).toBe(200);
  });

  it('returns 429 with a Retry-After header when over limit and enforcement is on', async () => {
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({ limited: true, count: 11, limit: 10, retryAfterSeconds: 20 });

    const res = await POST(makeImageRequest() as never);

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('20');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('POST /api/image-search — shared-secret header (C27)', () => {
  const originalFetch = global.fetch;
  const originalKey = process.env.HF_SPACE_WEB_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.HF_SPACE_WEB_KEY = 'test-web-secret';
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: [0.1, 0.2, 0.3] }),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.HF_SPACE_WEB_KEY = originalKey;
  });

  it('sends X-Philview-Vision-Key with the configured secret on the outgoing embed request', async () => {
    await POST(makeImageRequest() as never);

    const fetchMock = global.fetch as unknown as ReturnType<typeof vi.fn>;
    const [, requestInit] = fetchMock.mock.calls[0];
    expect(requestInit.headers).toEqual(
      expect.objectContaining({ 'X-Philview-Vision-Key': 'test-web-secret' })
    );
  });
});

// ── Photo search v2 ───────────────────────────────────────────────────────────────────────────────
const DIM = 384;
const basis = (i: number) => Array.from({ length: DIM }, (_, k) => (k === i ? 1 : 0));
/** A unit reference vector whose cosine with basis(0) is `score`. */
const refScoring = (score: number, other: number) =>
  basis(0).map((x, k) => x * score + (k === other ? Math.sqrt(1 - score * score) : 0));
const embeddingDoc = (id: string, vectors: number[][]) => ({
  id,
  data: () => ({ model: 'dinov2-small-cls@v1', vectors: vectors.map((vector, i) => ({ imageUrl: `https://img/${id}/${i}`, vector })) }),
});
const PROPS = [
  { id: 'a', name: 'Villa Hasen', location: 'Malolos', status: 'Available' },
  { id: 'b', name: 'Le Top House', location: 'Malolos', status: 'Sold' },
  { id: 'c', name: 'Tierra Vista', location: 'Malolos', status: 'Available' },
];
const v2Payload = { model: 'dinov2-small-cls@v1', dim: DIM, views: [basis(0), basis(5), basis(6)] };
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

describe('POST /api/image-search — v2 (photo search v2)', () => {
  const originalFetch = global.fetch;
  let calls: string[];

  const useSpace = (v2: ReturnType<typeof json>) => {
    calls = [];
    global.fetch = vi.fn(async (url: string) => {
      calls.push(url);
      return url.endsWith('/embed/v2') ? v2 : json({ embedding: [0.1, 0.2, 0.3] });
    }) as unknown as typeof fetch;
  };
  const paths = () => calls.map((u) => u.split('.space')[1]);

  beforeEach(async () => {
    vi.clearAllMocks();
    const { fetchProperties } = await import('@/lib/properties');
    vi.mocked(fetchProperties).mockResolvedValue(PROPS as never);
  });

  afterEach(async () => {
    global.fetch = originalFetch;
    mockEmbeddingDocs.value = [];
    const { fetchProperties } = await import('@/lib/properties');
    vi.mocked(fetchProperties).mockResolvedValue([]);
  });

  const search = async () => (await POST(makeImageRequest() as never)).json();

  it('identifies a listing above 0.65 with a 0.05 margin, keeping reply and action for older readers', async () => {
    mockEmbeddingDocs.value = [embeddingDoc('a', [refScoring(0.2, 9), refScoring(0.8, 10)]), embeddingDoc('b', [refScoring(0.6, 11)]), embeddingDoc('c', [refScoring(0.55, 12)])];
    useSpace(json(v2Payload));
    const body = await search();
    expect(paths()).toEqual(['/embed/v2']);
    expect(body.version).toBe(2);
    expect(body.verdict).toBe('identified');
    expect(body.reply).toBe('This looks like **Villa Hasen** in Malolos. Would you like to view it?');
    expect(body.action).toMatchObject({ name: 'show_property', payload: { propertyId: 'a', propertyName: 'Villa Hasen' } });
    // A taken house: name and status only.
    expect(body.matches).toEqual([
      { propertyId: 'a', name: 'Villa Hasen', score: 0.8 },
      { propertyId: 'b', name: 'Le Top House', score: 0.6, status: 'Sold' },
      { propertyId: 'c', name: 'Tierra Vista', score: 0.55 },
    ]);
  });

  it('answers "closest in style" for a similar photo, with no action', async () => {
    mockEmbeddingDocs.value = [embeddingDoc('a', [refScoring(0.7, 9)]), embeddingDoc('b', [refScoring(0.68, 11)]), embeddingDoc('c', [refScoring(0.3, 12)])];
    useSpace(json(v2Payload));
    const body = await search();
    expect(body.verdict).toBe('similar');
    expect(body.reply).toBe("I couldn't match that photo to one of our listings. Closest in style: Villa Hasen, Le Top House (Sold), Tierra Vista.");
    expect(body.action).toBeUndefined();
    expect(body.matches).toHaveLength(3);
  });

  it('answers none below 0.50 and opens the listings, as v1 did', async () => {
    mockEmbeddingDocs.value = [embeddingDoc('a', [refScoring(0.45, 9)])];
    useSpace(json(v2Payload));
    const body = await search();
    expect(body).toMatchObject({ version: 2, verdict: 'none', matches: [], action: { name: 'filter_properties' } });
    expect(body.reply).toMatch(/^I couldn't match that to our listings/);
  });

  it('ignores vectors of a listing that no longer exists, and of another model', async () => {
    mockEmbeddingDocs.value = [
      embeddingDoc('gone', [refScoring(0.99, 9)]),
      { id: 'c', data: () => ({ model: 'older@v0', vectors: [{ imageUrl: 'x', vector: refScoring(0.99, 9) }] }) },
      embeddingDoc('a', [refScoring(0.7, 9)]),
    ];
    useSpace(json(v2Payload));
    const body = await search();
    expect(body.matches.map((m: { propertyId: string }) => m.propertyId)).toEqual(['a']);
  });

  it('falls back to v1 unchanged when /embed/v2 is not deployed (404)', async () => {
    mockEmbeddingDocs.value = [embeddingDoc('a', [refScoring(0.8, 9)])];
    useSpace(json({ detail: 'Not Found' }, 404));
    const body = await search();
    expect(paths()).toEqual(['/embed/v2', '/embed']);
    expect(body.version).toBeUndefined();
    expect(body.reply).toMatch(/couldn't find a close match|hasn't been indexed/);
  });

  it('falls back to v1 on a malformed v2 payload', async () => {
    mockEmbeddingDocs.value = [embeddingDoc('a', [refScoring(0.8, 9)])];
    useSpace(json({ model: 'dinov2-small-cls@v1', views: [[1, 2, 3]] }));
    await search();
    expect(paths()).toEqual(['/embed/v2', '/embed']);
  });

  it('never calls /embed/v2 before any reference vectors exist', async () => {
    useSpace(json(v2Payload));
    const body = await search();
    expect(paths()).toEqual(['/embed']);
    expect(body.version).toBeUndefined();
  });

  it('a starting Space (503) gets the starting-up reply, without a second call', async () => {
    mockEmbeddingDocs.value = [embeddingDoc('a', [refScoring(0.8, 9)])];
    useSpace(json({}, 503));
    const body = await search();
    expect(calls).toHaveLength(1);
    expect(body.reply).toMatch(/starting up/);
  });

  it('sends the shared-secret header to /embed/v2 too', async () => {
    const originalKey = process.env.HF_SPACE_WEB_KEY;
    process.env.HF_SPACE_WEB_KEY = 'test-web-secret';
    mockEmbeddingDocs.value = [embeddingDoc('a', [refScoring(0.8, 9)])];
    useSpace(json(v2Payload));
    await search();
    const [, init] = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers).toEqual(expect.objectContaining({ 'X-Philview-Vision-Key': 'test-web-secret' }));
    process.env.HF_SPACE_WEB_KEY = originalKey;
  });
});
