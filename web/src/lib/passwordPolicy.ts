export type PasswordRule = {
  id: string;
  label: string;
  test: (password: string) => boolean;
};

export const PASSWORD_RULES: PasswordRule[] = [
  { id: 'length', label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { id: 'upper', label: 'One uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { id: 'lower', label: 'One lowercase letter', test: (p) => /[a-z]/.test(p) },
  { id: 'number', label: 'One number', test: (p) => /[0-9]/.test(p) },
  { id: 'symbol', label: 'One symbol (e.g. ! @ # $ %)', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export const validatePassword = (password: string): boolean =>
  PASSWORD_RULES.every((rule) => rule.test(password));

/**
 * The one password rule for the whole product, in message form.
 *
 * These two strings are duplicated verbatim in Android's `util/PasswordPolicy.kt`. There is no
 * build-time link between the platforms -- `src/__tests__/passwordPolicy.test.ts` pins them, and
 * that assertion is the link. Change one, change the other in the same pass.
 */
export const PASSWORD_TOO_SHORT = 'Password must be at least 8 characters.';
export const PASSWORD_MISSING_CLASSES =
  'Password must include uppercase, lowercase, a number, and a symbol.';

/**
 * Returns `null` when the password is acceptable, otherwise the reason to show.
 *
 * Length is reported before the character classes because it is the more actionable message when
 * a password fails both -- Android orders its checks identically.
 *
 * This DERIVES from `PASSWORD_RULES` rather than restating them, which is the point: the failure
 * this function exists to end was a second, hand-written copy of the rules in
 * `ProfileSettingsPage.tsx` drifting from the checklist users are actually shown. Adding a rule to
 * `PASSWORD_RULES` tightens this automatically.
 */
export const validatePasswordStrength = (password: string): string | null => {
  const lengthRule = PASSWORD_RULES.find((rule) => rule.id === 'length');
  if (lengthRule && !lengthRule.test(password)) return PASSWORD_TOO_SHORT;
  const characterRules = PASSWORD_RULES.filter((rule) => rule.id !== 'length');
  if (!characterRules.every((rule) => rule.test(password))) return PASSWORD_MISSING_CLASSES;
  return null;
};
