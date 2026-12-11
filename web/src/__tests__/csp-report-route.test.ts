import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Hoist stable mock refs so vi.mock factories can close over them ──────────
const { mockRateLimitEnforce, mockCheckRateLimit } = vi.hoisted(() => ({
  mockRateLimitEnforce: { value: true },
  mockCheckRateLimit: vi.fn(),
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mockCheckRateLimit,
  getClientIp: vi.fn(() => '192.178.8.66'),
  get RATE_LIMIT_ENFORCE() {
    return mockRateLimitEnforce.value;
  },
}));

// ── Import route AFTER mocks are registered ──────────────────────────────────
import { POST } from '@/app/api/csp-report/route';

const fontReport = () => ({
  type: 'csp-violation',
  age: 5,
  url: 'https://philview.org/properties',
  body: {
    documentURL: 'https://philview.org/properties',
    effectiveDirective: 'font-src',
    blockedURL: 'https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2',
    originalPolicy: `font-src 'self' data: ${'https://example.invalid '.repeat(56)}`,
    disposition: 'report',
  },
});

const post = (body: string) =>
  POST(new Request('http://localhost/api/csp-report', { method: 'POST', body }) as never);

describe('/api/csp-report', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mockRateLimitEnforce.value = true;
    mockCheckRateLimit.mockReset();
    mockCheckRateLimit.mockResolvedValue({ limited: false, count: 1, limit: 60, retryAfterSeconds: 60 });
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it('ACCEPTS a batch bigger than the old 64 KB cap — the 413 that hid every Map View', async () => {
    const body = JSON.stringify(Array.from({ length: 190 }, fontReport));
    expect(body.length).toBeGreaterThan(64 * 1024);

    const res = await post(body);

    expect(res.status).toBe(204);
    // 190 identical violations become ONE line, with the count carried.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toBe(
      '[csp-report] directive=font-src blocked=https://fonts.gstatic.com count=190 document=https://philview.org/properties',
    );
  });

  it('still refuses a body no browser would send', async () => {
    const res = await post('x'.repeat(1024 * 1024 + 1));
    expect(res.status).toBe(413);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads the legacy report-uri shape too', async () => {
    const res = await post(
      JSON.stringify({
        'csp-report': {
          'document-uri': 'https://philview.org/login',
          'effective-directive': 'connect-src',
          'blocked-uri': 'https://www.google.com/recaptcha/api2/clr?k=SITEKEY',
        },
      }),
    );
    expect(res.status).toBe(204);
    expect(warn.mock.calls[0][0]).toBe(
      '[csp-report] directive=connect-src blocked=https://www.google.com count=1 document=https://philview.org/login',
    );
  });

  it('acknowledges malformed JSON without logging or erroring', async () => {
    const res = await post('{not json');
    expect(res.status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });

  it('answers 429 when rate limited and enforcement is on', async () => {
    mockCheckRateLimit.mockResolvedValue({ limited: true, count: 61, limit: 60, retryAfterSeconds: 42 });
    const res = await post(JSON.stringify([fontReport()]));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('42');
    expect(warn).not.toHaveBeenCalled();
  });
});
