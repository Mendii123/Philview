/**
 * Phone-number fields (team QA 2026-10-25): digits only, at most 11 -- a Philippine mobile number
 * such as 09171234567. Mirrored in Android's `util/PhoneNumber.kt`; the tests on both sides are the link.
 */
export const PHONE_DIGITS = 11;

/** What a phone field shows after a keystroke: everything but digits dropped, cut at 11. */
export function typePhoneNumber(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, PHONE_DIGITS);
}

/** Why a submitted phone number is not acceptable, or null. Empty is allowed: the field is optional. */
export function phoneNumberProblem(phone: string): string | null {
  const digits = phone.trim();
  if (!digits) return null;
  if (!/^\d+$/.test(digits) || digits.length !== PHONE_DIGITS) {
    return `Enter an ${PHONE_DIGITS}-digit mobile number, for example 09171234567.`;
  }
  return null;
}
