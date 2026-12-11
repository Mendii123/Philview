import {afterEach, describe, expect, it, vi} from 'vitest';
import {verifyCaptchaForAuth} from '@/lib/captchaCheck';

describe('required auth verification', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('never sends a blank token', async () => {
    const request = vi.fn(); vi.stubGlobal('fetch', request);
    expect(await verifyCaptchaForAuth('  ', 'signin')).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });
  it('requires a successful server response with boolean success', async () => {
    const request = vi.fn().mockResolvedValue(new Response('{"success":true}'));
    vi.stubGlobal('fetch', request);
    expect(await verifyCaptchaForAuth('token', 'signup')).toBe(true);
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({token:'token', action:'signup'});
  });
  it('rejects HTTP errors even if their body claims success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"success":true}', {status:503})));
    expect(await verifyCaptchaForAuth('token', 'signin')).toBe(false);
  });
  it('rejects malformed responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Gateway error</html>')));
    expect(await verifyCaptchaForAuth('token', 'signin')).toBe(false);
  });
  it('rejects network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await verifyCaptchaForAuth('token', 'signin')).toBe(false);
  });
  it('rejects missing or non-boolean success values', async () => {
    for (const body of ['{}', 'null', '{"success":"true"}', '{"success":false}']) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)));
      expect(await verifyCaptchaForAuth('token', 'signup')).toBe(false);
    }
  });
});
