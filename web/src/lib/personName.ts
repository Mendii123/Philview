/**
 * Person-name fields (mock defense 2026-10-21, M14 + M15): no underscores or symbols, and each word
 * capitalised as it is typed. Letters (any script, so "Ñ" and "é" stay), spaces, hyphens,
 * apostrophes and periods are kept: "Ma. Cristina", "O'Neil", "Dela Cruz-Santos". Mirrored in
 * Android's `util/PersonName.kt`; the tests on both sides are the link.
 */
const NOT_NAME_CHAR = /[^\p{L}\p{M} .'-]/gu;

/** What a name field shows after a keystroke: symbols dropped, each word's first letter upper case. */
export function typePersonName(raw: string): string {
  return raw
    .replace(NOT_NAME_CHAR, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^ +/, '')
    .replace(/(^|[ \-'.])(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
}

/** The name a sign-in keeps: the saved one wins, so signing in never undoes a Profile edit. */
export function nameOnSignIn(saved: unknown, fallback: string): string {
  return typeof saved === 'string' && saved.trim() ? saved : fallback;
}

/** Why a submitted name is not acceptable, or null. */
export function personNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Please enter a name.';
  if (NOT_NAME_CHAR.test(trimmed)) {
    NOT_NAME_CHAR.lastIndex = 0;
    return 'Use letters, spaces, hyphens, apostrophes and periods only.';
  }
  if (!/\p{L}/u.test(trimmed)) return 'Please enter a name.';
  return null;
}
