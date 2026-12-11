import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { sendEmailVerification, currentUser } = vi.hoisted(() => ({
  sendEmailVerification: vi.fn(),
  currentUser: { getIdToken: vi.fn(async () => 'token') },
}));
vi.mock('firebase/auth', () => ({ sendEmailVerification }));
vi.mock('@/lib/firebaseClient', () => ({ auth: { currentUser, app: { options: { apiKey: 'key' } } } }));

import { requestVerificationEmail } from '@/lib/verificationEmail';
import { isCurrentPassword } from '@/lib/passwordReuse';

const fetchMock = vi.fn();
beforeEach(() => {
  sendEmailVerification.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: unknown = {}) => ({ ok: status < 300, status, json: async () => body });

describe('requestVerificationEmail', () => {
  it("sends Philview's own email and nothing else when the route answers ok", async () => {
    fetchMock.mockResolvedValue(answer(200));
    await requestVerificationEmail();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/verify-email');
    expect(sendEmailVerification).not.toHaveBeenCalled();
  });

  it("falls back to Firebase's email on 503, any 5xx, or a network failure", async () => {
    for (const outcome of [answer(503), answer(500)]) {
      fetchMock.mockResolvedValueOnce(outcome);
      await requestVerificationEmail();
    }
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await requestVerificationEmail();
    expect(sendEmailVerification).toHaveBeenCalledTimes(3);
  });

  it("throws the server's message on a real refusal instead of sending a second email", async () => {
    fetchMock.mockResolvedValue(answer(429, { error: 'Too many requests.' }));
    await expect(requestVerificationEmail()).rejects.toThrow('Too many requests.');
    expect(sendEmailVerification).not.toHaveBeenCalled();
  });
});

describe('isCurrentPassword', () => {
  it('is true only when the sign-in check accepts the password', async () => {
    fetchMock.mockResolvedValueOnce(answer(200));
    expect(await isCurrentPassword('a@b.c', 'Same1!pass')).toBe(true);
    fetchMock.mockResolvedValueOnce(answer(400));
    expect(await isCurrentPassword('a@b.c', 'Other1!pass')).toBe(false);
  });

  it('never blocks a change: errors and blank input answer false', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await isCurrentPassword('a@b.c', 'x')).toBe(false);
    expect(await isCurrentPassword('', 'x')).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
