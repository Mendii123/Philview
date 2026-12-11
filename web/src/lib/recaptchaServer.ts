type SiteVerifyResponse = {
  success: boolean;
  score?: number;
  action?: string;
  "error-codes"?: string[];
};

export type RecaptchaVerification = { success: boolean; score?: number; error?: string[] };

const MIN_SCORE = 0.5;

/**
 * Verifies a reCAPTCHA v3 token against Google's siteverify endpoint.
 * Returns { success: true } without calling Google when RECAPTCHA_SECRET_KEY
 * isn't configured — graceful no-op for local/dev environments without keys.
 */
export async function verifyRecaptchaToken(
  token: string | undefined,
  action?: string
): Promise<RecaptchaVerification> {
  const secret = process.env.RECAPTCHA_SECRET_KEY;
  if (!secret) {
    return { success: true };
  }
  if (!token) {
    return { success: false, error: ["missing-token"] };
  }

  const params = new URLSearchParams({ secret, response: token });
  const verifyRes = await fetch("https://www.google.com/recaptcha/api/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  const result = (await verifyRes.json()) as SiteVerifyResponse;

  if (!result.success) {
    return { success: false, error: result["error-codes"] ?? ["unknown"] };
  }
  if (action && result.action && action !== result.action) {
    return { success: false, error: ["action-mismatch"] };
  }
  if (typeof result.score === "number" && result.score < MIN_SCORE) {
    return { success: false, score: result.score, error: ["low-score"] };
  }

  return { success: true, score: result.score };
}
