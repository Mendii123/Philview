package com.example.philview_mobile.util

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

enum class TurnstileStatus { LOADING, READY, FAILED }

/** Longer than web's 10 s: the widget's WebView starts cold on the first screen of a slow phone. */
const val TURNSTILE_LOAD_TIMEOUT_MS = 20_000L

/**
 * What stops a sign-in before Turnstile has passed, or null. Mirrors web's `turnstileBlock()`
 * (`src/lib/turnstileGate.ts`). A failed or timed-out widget requires a retry.
 */
fun turnstileBlock(status: TurnstileStatus, token: String): String? = when {
    status == TurnstileStatus.READY && token.isNotBlank() -> null
    status == TurnstileStatus.FAILED -> "The security check could not load. Retry the security check to continue."
    status == TurnstileStatus.READY -> "Please complete the security check."
    else -> "The security check is still loading. Please try again in a moment."
}

/**
 * Authentication requires a successful response from the server's Turnstile verification.
 * Missing tokens, network failures and unreadable/non-success responses all block the attempt.
 */
suspend fun captchaAllowsSignIn(baseUrl: String, token: String, action: String): Boolean {
    if (token.isBlank()) return false
    return runCatching {
        withContext(Dispatchers.IO) {
            val connection = (URL("$baseUrl/api/verify-captcha").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 15000
                readTimeout = 15000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
            try {
                connection.outputStream.use {
                    it.write(JSONObject().put("token", token).put("action", action).toString().toByteArray())
                }
                val status = connection.responseCode
                val stream = if (status < 400) connection.inputStream else connection.errorStream
                captchaPasses(stream?.bufferedReader()?.use { it.readText() }, status)
            } finally {
                connection.disconnect()
            }
        }
    }.getOrDefault(false)
}

/** Only a successful HTTP response containing the boolean success:true passes. */
internal fun captchaPasses(body: String?, status: Int = 200): Boolean = status in 200..299 &&
    runCatching { Json.parseToJsonElement(body.orEmpty()).jsonObject }
        .map {
            val success = it["success"]?.jsonPrimitive
            success != null && !success.isString && success.booleanOrNull == true
        }
        .getOrDefault(false)
