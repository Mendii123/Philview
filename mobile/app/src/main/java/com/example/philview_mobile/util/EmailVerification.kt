package com.example.philview_mobile.util

/**
 * B92 -- who must verify their email before reaching the app. **Mirror of web's
 * `src/lib/emailVerification.ts`: same cutoff, same rule.** No build-time link; the tests on each
 * side are the link. Change both in one pass.
 *
 * Before B92 the app sent NO verification email at all, and the website's check was a screen a
 * reload skipped. The gate now runs on both routes into a session here: the sign-in/sign-up callback
 * (`AuthScreen` -> `onLogin`) and the auth-state listener (cold start, the equivalent of a reload).
 *
 * **Scoped so nobody who could sign in yesterday is locked out today:** customers only (a missing
 * role reads as `client`, as on web), password accounts only (a Google sign-in is verified by
 * Google), and only accounts created on/after [REQUIRED_SINCE_EPOCH_MS]. An unknown creation time
 * fails OPEN -- the pre-B92 behaviour, never a lockout.
 */
object EmailVerification {
    /** 2026-09-30T00:00:00Z. `EmailVerificationTest` pins this against the ISO string web uses. */
    const val REQUIRED_SINCE_ISO: String = "2026-09-30T00:00:00Z"
    const val REQUIRED_SINCE_EPOCH_MS: Long = 1_790_726_400_000L

    fun requires(
        role: String?,
        emailVerified: Boolean,
        providerIds: List<String>,
        creationTimestampMs: Long?
    ): Boolean {
        if ((role ?: "client") != "client") return false
        if (emailVerified) return false
        if ("password" !in providerIds) return false
        val created = creationTimestampMs ?: return false
        if (created <= 0L) return false
        return created >= REQUIRED_SINCE_EPOCH_MS
    }
}
