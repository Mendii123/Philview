package com.example.philview_mobile.util

/**
 * B94 -- "Forgot Password?" on the sign-in screen. Until v1.11.2 the button's `onClick` was empty:
 * a customer who forgot their password had no way to reset it inside the app.
 *
 * **Mirror of web's `src/lib/passwordReset.ts`**: ask the website's `/api/password-reset` for
 * Philview's own branded email, and when that route is not configured (HTTP 503) fall back to
 * Firebase's built-in email, so a reset is never impossible. No build-time link; the tests on each
 * side are the link.
 *
 * **It never says whether an account exists.** The route answers `{ ok: true }` for an unknown or
 * archived address, and [SENT_MESSAGE] is worded for that: the same text whatever the outcome.
 */
object PasswordReset {
    const val SENT_MESSAGE: String =
        "If an account exists for that email, a reset link is on its way. Check your inbox and your spam folder."
    const val NEEDS_EMAIL_MESSAGE: String = "Enter your email address above, then tap Forgot Password."
    const val INVALID_EMAIL_MESSAGE: String = "Enter a valid email address."
    const val UNREACHABLE_MESSAGE: String = "Could not reach the server. Check your connection and try again."
    const val FAILED_MESSAGE: String = "The reset email could not be sent. Try again."

    /** The route's own length cap and shape check, so a bad address is refused before any request. */
    private const val MAX_EMAIL_LENGTH = 254
    private val EMAIL_SHAPE = Regex("""^[^\s@]+@[^\s@]+\.[^\s@]+$""")

    /** What to do after the route answered. */
    sealed class Step {
        /** The request was accepted: show [SENT_MESSAGE]. */
        object Sent : Step()

        /** The route has no mail key: send Firebase's own reset email instead. */
        object UseFirebaseFallback : Step()

        /** Show this message as an error. */
        data class Failed(val message: String) : Step()
    }

    /** The email as the route will read it: trimmed and lower-cased. */
    fun normalizeEmail(raw: String): String = raw.trim().lowercase()

    /** Null when [email] can be sent; otherwise the message to show instead of sending. */
    fun emailError(email: String): String? {
        val normalized = normalizeEmail(email)
        return when {
            normalized.isEmpty() -> NEEDS_EMAIL_MESSAGE
            normalized.length > MAX_EMAIL_LENGTH || !EMAIL_SHAPE.matches(normalized) -> INVALID_EMAIL_MESSAGE
            else -> null
        }
    }

    /** Maps the route's HTTP status (and its `error` text, when it sent one) to the next step. */
    fun stepFor(status: Int, serverError: String?): Step {
        val error = serverError?.trim().orEmpty()
        return when {
            status in 200..299 -> Step.Sent
            status == 503 -> Step.UseFirebaseFallback
            status == 400 -> Step.Failed(error.ifEmpty { INVALID_EMAIL_MESSAGE })
            else -> Step.Failed(error.ifEmpty { FAILED_MESSAGE })
        }
    }
}
