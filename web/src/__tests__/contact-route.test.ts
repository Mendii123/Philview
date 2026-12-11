import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Hoist stable mock refs so vi.mock factories can close over them ──────────
const { mockRateLimitEnforce, mockDbAdd, mockUsersGet, mockBatchCommit, mockVerifyIdToken } = vi.hoisted(() => ({
  mockRateLimitEnforce: { value: false },
  mockDbAdd: vi.fn().mockResolvedValue({ id: 'inquiry123' }),
  mockUsersGet: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
  mockBatchCommit: vi.fn().mockResolvedValue(undefined),
  mockVerifyIdToken: vi.fn(),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({ verifyIdToken: mockVerifyIdToken })),
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: vi.fn(() => ({
      add: mockDbAdd,
      where: vi.fn(() => ({ get: mockUsersGet })),
      doc: vi.fn(() => ({})),
    })),
    batch: vi.fn(() => ({ set: vi.fn(), commit: mockBatchCommit })),
  })),
  FieldValue: { serverTimestamp: vi.fn(() => 'mock-timestamp') },
}));

vi.mock('@/lib/recaptchaServer', () => ({
  verifyRecaptchaToken: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ limited: false, count: 1, limit: 5, retryAfterSeconds: 60 }),
  getClientIp: vi.fn(() => '127.0.0.1'),
  get RATE_LIMIT_ENFORCE() {
    return mockRateLimitEnforce.value;
  },
}));

// ── Import route AFTER mocks are registered ──────────────────────────────────
import { POST } from '@/app/api/contact/route';

const makeBody = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    name: 'Alice',
    email: 'alice@test.com',
    subject: 'General Inquiry',
    message: 'Hello, I have a question.',
    recaptchaToken: 'token',
    ...overrides,
  });

const makeRequest = (body: string, idToken?: string) =>
  new Request('http://localhost/api/contact', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(idToken ? { authorization: `Bearer ${idToken}` } : {}),
    },
    body,
  });

// Q35c: an inquiry is only visible to the customer who sent it if it carries their `userId` —
// the deployed rule is `resource.data.userId == request.auth.uid`. These pin the three paths.
//
// They also pin the decision NOT to key this on email. `clientEmail` arrives as unvalidated
// request-body input, so it never established ownership; and password accounts in this project
// are not email-verified, so `request.auth.token.email` could not have repaired it either.
describe('POST /api/contact — linking an inquiry to a signed-in submitter (Q35c)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbAdd.mockResolvedValue({ id: 'inquiry123' });
    mockUsersGet.mockResolvedValue({ empty: true, docs: [] });
  });

  it('omits userId entirely for an anonymous submission, and still succeeds', async () => {
    const res = await POST(makeRequest(makeBody()));

    expect(res.status).toBe(200);
    expect(mockVerifyIdToken).not.toHaveBeenCalled();
    const written = mockDbAdd.mock.calls[0]![0] as Record<string, unknown>;
    // Absent, not null and not "" — a rule comparing against a placeholder would be a hole.
    expect('userId' in written).toBe(false);
    expect(written.clientEmail).toBe('alice@test.com');
  });

  it('records userId and prefers the token email when the submitter is signed in', async () => {
    mockVerifyIdToken.mockResolvedValueOnce({ uid: 'user-abc', email: 'real@verified.com' });

    const res = await POST(makeRequest(makeBody(), 'good-token'));

    expect(res.status).toBe(200);
    expect(mockVerifyIdToken).toHaveBeenCalledWith('good-token');
    const written = mockDbAdd.mock.calls[0]![0] as Record<string, unknown>;
    expect(written.userId).toBe('user-abc');
    // The typed address loses to the token's, which is the only one we have assurance about.
    expect(written.clientEmail).toBe('real@verified.com');
  });

  it('treats an invalid or expired token as anonymous rather than failing the submission', async () => {
    mockVerifyIdToken.mockRejectedValueOnce(new Error('token expired'));

    const res = await POST(makeRequest(makeBody(), 'stale-token'));

    // The form must keep working when a session lapses mid-visit.
    expect(res.status).toBe(200);
    const written = mockDbAdd.mock.calls[0]![0] as Record<string, unknown>;
    expect('userId' in written).toBe(false);
    expect(written.clientEmail).toBe('alice@test.com');
  });

  it('ignores a malformed Authorization header without calling verifyIdToken', async () => {
    const req = new Request('http://localhost/api/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Basic abc123' },
      body: makeBody(),
    });

    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mockVerifyIdToken).not.toHaveBeenCalled();
    const written = mockDbAdd.mock.calls[0]![0] as Record<string, unknown>;
    expect('userId' in written).toBe(false);
  });
});

describe('POST /api/contact — rate limiting (C25)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbAdd.mockResolvedValue({ id: 'inquiry123' });
    mockUsersGet.mockResolvedValue({ empty: true, docs: [] });
  });

  afterEach(() => {
    mockRateLimitEnforce.value = false;
  });

  it('checks the rate limit and still creates the inquiry when limited (log-only)', async () => {
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({ limited: true, count: 6, limit: 5, retryAfterSeconds: 15 });

    const res = await POST(makeRequest(makeBody()));

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ route: 'contact', limit: 5, windowSeconds: 60, identity: 'ip:127.0.0.1' })
    );
    expect(res.status).toBe(200);
    expect(mockDbAdd).toHaveBeenCalled();
  });

  it('returns 429 with a Retry-After header when over limit and enforcement is on', async () => {
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({ limited: true, count: 6, limit: 5, retryAfterSeconds: 15 });

    const res = await POST(makeRequest(makeBody()));

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('15');
    expect(mockDbAdd).not.toHaveBeenCalled();
  });
});
