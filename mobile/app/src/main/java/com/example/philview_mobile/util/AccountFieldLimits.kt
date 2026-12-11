package com.example.philview_mobile.util

/**
 * QA #7: one length cap for the account NAME and EMAIL fields -- sign-up (`AuthScreen`) and the
 * profile edit dialog (`ProfileScreen`). The phone field is digits only, at most 11 (`PhoneNumber.kt`).
 *
 * Before this nothing on either platform was capped, so a long unbroken name reached every list row
 * that shows a customer's name. Mirrors web's `ACCOUNT_TEXT_MAX_LENGTH` (`src/lib/accountFieldLimits.ts`)
 * with no build-time link: `AccountFieldLimitsTest` and web's `accountFieldLimits.test.ts` pin the
 * same literal 128, so change both in one pass. Both platforms write the same `users/{uid}` name
 * fields, which is why the two caps must agree.
 *
 * **Passwords are deliberately NOT capped, as on web:** a cap truncates a pasted password at sign-up,
 * and a sign-in field without the same cap would then never match it.
 *
 * **A courtesy, not the control.** Anyone with an ID token can write Firestore directly, so only a
 * rule or a server route can actually enforce a length.
 */
const val ACCOUNT_TEXT_MAX_LENGTH = 128

/** The middle initial is stored as one uppercase letter (`take(1)` at save), so the field takes one. */
const val MIDDLE_INITIAL_MAX_LENGTH = 1

/**
 * The value to keep from an `onValueChange`, behaving like a browser's `maxLength`:
 * - within the cap, the change is taken as is;
 * - a paste that would overflow keeps its first [ACCOUNT_TEXT_MAX_LENGTH] characters rather than
 *   being dropped whole;
 * - a value already over the cap (saved before it existed) is never cut down by an edit -- it may be
 *   shortened, but not grown -- so opening the profile editor cannot silently truncate a name.
 */
fun capAccountText(current: String, proposed: String): String =
    capText(current, proposed, ACCOUNT_TEXT_MAX_LENGTH)

private fun capText(current: String, proposed: String, max: Int): String = when {
    proposed.length <= max -> proposed
    proposed.length <= current.length -> proposed
    current.length > max -> current
    else -> proposed.take(max)
}

/**
 * Letters only, at most [MIDDLE_INITIAL_MAX_LENGTH], upper case as typed: "d." becomes "D" (team QA
 * 2026-10-27: the field showed a lower-case "a" although sign-up saves it upper case).
 */
fun capMiddleInitial(proposed: String): String =
    proposed.filter { it.isLetter() }.take(MIDDLE_INITIAL_MAX_LENGTH).uppercase()
