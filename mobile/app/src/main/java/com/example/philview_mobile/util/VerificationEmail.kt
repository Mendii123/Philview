package com.example.philview_mobile.util

import com.google.firebase.auth.FirebaseUser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.resume

/**
 * Team QA 2026-10-25 (web `src/lib/verificationEmail.ts`): the "verify your email" goes through the
 * website's `/api/verify-email`, so the email is Philview's own and its link opens philview.org's
 * Verify your email page instead of Firebase's bare default handler. Falls back to Firebase's
 * `sendEmailVerification` when the route is not configured (503), fails (5xx) or cannot be reached,
 * so verification is never impossible. True when an email went out.
 */
suspend fun requestVerificationEmail(baseUrl: String, user: FirebaseUser): Boolean {
    val token = suspendCancellableCoroutine<String?> { continuation ->
        user.getIdToken(false).addOnCompleteListener { task ->
            if (continuation.isActive) continuation.resume(if (task.isSuccessful) task.result?.token else null)
        }
    }
    val status = if (token == null) null else runCatching {
        withContext(Dispatchers.IO) {
            val connection = (URL("$baseUrl/api/verify-email").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 15000
                readTimeout = 30000
                setRequestProperty("Authorization", "Bearer $token")
            }
            try {
                connection.responseCode
            } finally {
                connection.disconnect()
            }
        }
    }.getOrNull()
    when (verificationRouteOutcome(status)) {
        VerificationRouteOutcome.SENT -> return true
        VerificationRouteOutcome.REFUSED -> return false
        VerificationRouteOutcome.FALLBACK -> Unit
    }
    return suspendCancellableCoroutine { continuation ->
        user.sendEmailVerification().addOnCompleteListener { task ->
            if (continuation.isActive) continuation.resume(task.isSuccessful)
        }
    }
}

enum class VerificationRouteOutcome { SENT, REFUSED, FALLBACK }

/**
 * What the route's status means (web `verificationEmail.ts`): 2xx sent; a 4xx is a real refusal
 * (429: too many in ten minutes) and is not retried another way; 5xx, 503 or no answer at all
 * falls back to Firebase's own email.
 */
fun verificationRouteOutcome(status: Int?): VerificationRouteOutcome = when {
    status == null -> VerificationRouteOutcome.FALLBACK
    status in 200..299 -> VerificationRouteOutcome.SENT
    status in 400..499 -> VerificationRouteOutcome.REFUSED
    else -> VerificationRouteOutcome.FALLBACK
}
