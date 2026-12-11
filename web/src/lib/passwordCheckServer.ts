/**
 * Server-side check of an account's password, for an action that must not rest on the browser alone
 * (team QA 2026-11-01, QG-10). `returnSecureToken: false`: it mints no session. A re-authentication
 * would, and its new `auth_time` voids the staff code (`secondFactorSatisfied()`), which leaves a real
 * Owner or Director refused everywhere until the next sign-in. Fails closed.
 */
export async function passwordMatches(email: string | undefined, password: string | undefined): Promise<boolean> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey || !email || !password) return false;
  try {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
