package com.example.philview_mobile.util

/**
 * The one password rule on Android, used by **every** flow that sets a password.
 *
 * These mirror the web app's `passwordPolicy.ts` — 8+ characters with an uppercase, a lowercase,
 * a number and a symbol. If web's rules change, change these in the same pass.
 *
 * **Why this file is the only copy.** Until 2026-08-20 there were four different answers to
 * "what is a valid password?" across the two platforms: web signup enforced the full rule, web
 * *password change* used a laxer inline copy with no symbol, this file mirrored that laxer copy,
 * and Android **signup enforced nothing at all** beyond Firebase's own 6-character minimum. Since
 * both platforms share one Firebase project and one user pool, the strict rule could be walked
 * around simply by choosing a different screen. Anything on Android that accepts a new password
 * goes through here — do not add a second set of checks at a call site.
 */

/** The message shown when a password is too short. Matches web's wording. */
private const val TOO_SHORT = "Password must be at least 8 characters."

/** The message shown when a password lacks a required character class. Matches web's wording. */
private const val MISSING_CLASSES = "Password must include uppercase, lowercase, a number, and a symbol."

private const val MIN_LENGTH = 8

/** One requirement in the live checklist under a new-password field. */
data class PasswordRule(val id: String, val label: String, val test: (String) -> Boolean)

/**
 * The checklist sign-up shows under the password from the first keystroke (team QA 2026-10-27:
 * the requirements appeared only after a failed submit). Labels and order mirror web's
 * `PASSWORD_RULES` (`src/lib/passwordPolicy.ts`); the tests are the link. The predicates are the
 * ones [validatePasswordStrength] uses, so a fully ticked list is exactly a password it accepts.
 */
val PASSWORD_RULES: List<PasswordRule> = listOf(
    PasswordRule("length", "At least 8 characters") { it.length >= MIN_LENGTH },
    PasswordRule("upper", "One uppercase letter") { p -> p.any { it in 'A'..'Z' } },
    PasswordRule("lower", "One lowercase letter") { p -> p.any { it in 'a'..'z' } },
    PasswordRule("number", "One number") { p -> p.any { it in '0'..'9' } },
    PasswordRule("symbol", "One symbol (e.g. ! @ # \$ %)") { p -> p.any { it.isAsciiSymbol() } },
)

/**
 * The strength rule on its own, for flows that have already done their own field checks —
 * `AuthScreen`'s signup, which validates email and name first.
 *
 * Returns `null` when the password is acceptable, otherwise the reason to show.
 *
 * Length is reported before the character classes because it is the more actionable message when
 * a password fails both.
 */
fun validatePasswordStrength(password: String): String? {
    if (password.length < MIN_LENGTH) {
        return TOO_SHORT
    }
    val hasUpper = password.any { it in 'A'..'Z' }
    val hasLower = password.any { it in 'a'..'z' }
    val hasDigit = password.any { it in '0'..'9' }
    // Anything outside A-Za-z0-9 counts, matching web's `/[^A-Za-z0-9]/` exactly. Deliberately not
    // a fixed punctuation list: narrowing it here would reject passwords web accepts.
    val hasSymbol = password.any { it.isAsciiSymbol() }
    if (!hasUpper || !hasLower || !hasDigit || !hasSymbol) {
        return MISSING_CLASSES
    }
    return null
}

/**
 * Rules for a customer-initiated password change: the two fields must be filled and matching,
 * then the shared strength rule applies.
 *
 * Returns `null` when the change is allowed, otherwise the reason to show the customer.
 * Same shape as [canRespondToQuotation] in `Quotations.kt`.
 */
fun validatePasswordChange(newPassword: String, confirmPassword: String): String? {
    if (newPassword.isBlank() || confirmPassword.isBlank()) {
        return "Please fill in all password fields."
    }
    if (newPassword != confirmPassword) {
        return "New password and confirmation do not match."
    }
    return validatePasswordStrength(newPassword)
}

/**
 * Web's `/[^A-Za-z0-9]/` exactly (Q66): any character that is not an ASCII letter or digit counts as
 * the symbol, so "é" is a symbol on both platforms, and the class rules above are ASCII-only like web's.
 */
private fun Char.isAsciiSymbol(): Boolean = this !in 'A'..'Z' && this !in 'a'..'z' && this !in '0'..'9'
