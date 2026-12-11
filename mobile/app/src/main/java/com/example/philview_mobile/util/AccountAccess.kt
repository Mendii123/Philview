package com.example.philview_mobile.util

import com.google.firebase.auth.FirebaseAuthException

/**
 * Who may use this app once signed in (scope audit, 2026-10-18).
 *
 * Two thesis-scope rules the app did not enforce before:
 * - **Archived accounts are blocked from login.** `users/{uid}.archived` was written (as `false`) but
 *   never read, so an archived customer kept full access on Android.
 * - **The app is customer-only.** Staff (owner/director/broker/accountant/marketing) use the web
 *   dashboards, where their emailed sign-in code lives; signing in here skipped it and showed them
 *   customer screens.
 *
 * Archived wins over staff: the archived message is the one that tells the person what to do.
 * A missing role reads as `client` ([isCustomerRole]), so a brand-new account whose `users/{uid}`
 * document does not exist yet is let in, exactly as before.
 */
enum class AccountAccess { ALLOWED, ARCHIVED, STAFF }

/** Verbatim from the website's sign-in, so both platforms say the same thing. */
const val ARCHIVED_ACCOUNT_MESSAGE =
    "This account is archived and cannot sign in. Contact the director or owner to restore access."

const val STAFF_ACCOUNT_MESSAGE = "Staff accounts sign in on the Philview website."

/** Firebase Auth's code for a disabled account; the website disables archived accounts in Auth. */
const val AUTH_ERROR_USER_DISABLED = "ERROR_USER_DISABLED"

fun decideAccountAccess(role: String?, archived: Boolean): AccountAccess = when {
    archived -> AccountAccess.ARCHIVED
    !isCustomerRole(role) -> AccountAccess.STAFF
    else -> AccountAccess.ALLOWED
}

/** The sign-in screen's message for a refused account, or null when it may continue. */
fun AccountAccess.blockedMessage(): String? = when (this) {
    AccountAccess.ALLOWED -> null
    AccountAccess.ARCHIVED -> ARCHIVED_ACCOUNT_MESSAGE
    AccountAccess.STAFF -> STAFF_ACCOUNT_MESSAGE
}

/** True for Firebase Auth's disabled-account error (sign-in, Google sign-in, or a session refresh). */
fun isDisabledAccountError(error: Exception?): Boolean =
    (error as? FirebaseAuthException)?.errorCode == AUTH_ERROR_USER_DISABLED

/** A failed sign-in's message: a disabled account reads as archived, anything else as Firebase words it. */
fun signInErrorMessage(error: Exception, fallback: String): String =
    if (isDisabledAccountError(error)) ARCHIVED_ACCOUNT_MESSAGE else error.localizedMessage ?: fallback
