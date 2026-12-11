package com.example.philview_mobile.util

import java.net.URI
import java.net.URL

// Keep URL trust logic centralized so it can be unit-tested and reused.
internal fun parseTrustedModelUrl(rawUrl: String): URL? {
    val uri = runCatching { URI(rawUrl.trim()) }.getOrNull() ?: return null
    if (!uri.isAbsolute) return null
    if (!uri.scheme.equals("https", ignoreCase = true)) return null
    if (!uri.userInfo.isNullOrBlank()) return null
    val host = uri.host?.lowercase() ?: return null
    if (host !in setOf("firebasestorage.googleapis.com", "storage.googleapis.com")) return null
    val port = uri.port
    if (port != -1 && port != 443) return null
    return runCatching { uri.toURL() }.getOrNull()
}

