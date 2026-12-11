/** Auth requires an explicit successful server verification, including on network failures. */
export async function verifyCaptchaForAuth(token: string, action: string): Promise<boolean> {
  if (!token.trim()) return false;
  try {
    const response = await fetch('/api/verify-captcha', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, action }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return false;
    const result: unknown = await response.json();
    return typeof result === 'object' && result !== null && 'success' in result && result.success === true;
  } catch {
    return false;
  }
}
