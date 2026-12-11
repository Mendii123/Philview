package com.example.philview_mobile.util

import java.security.MessageDigest

/**
 * Cache file naming for models fetched by URL, with an optional version token (B69, second half).
 *
 * **Why a token instead of a round trip.** `ArViewerScreen` revalidates by reading each model's
 * Storage object metadata (B87; it used a conditional HEAD to the token URL under B69) because an AR
 * session loads one property model plus a handful of placed items — a cheap round trip. The Unity
 * editor's pre-cache walks the **whole 217-item furniture catalog** on every launch, so the same
 * approach would add 217 round trips before the editor opens. Instead the key carries a version
 * the app **already has in hand**: the furniture document's `updatedAt`, which
 * `orderFurnitureCatalog` is reading anyway to sort by. A re-upload writes a new `updatedAt`, the key
 * changes, and the stale file is bypassed — **at zero network cost.**
 *
 * **What this does not cover, deliberately.** Replacing the bytes at a URL *without* touching the
 * Firestore row is invisible to this scheme. That is the trade for making it free, and it is
 * acceptable because both writers of this collection — `scripts/seed_furniture_catalog.js` and web's
 * `saveFurnitureEdits` — write `updatedAt` on every write. If a path ever appears that uploads a
 * model without touching the row, this stops protecting it and the AR-style revalidation is the
 * answer for that path.
 */
fun modelCacheFileName(
    url: String,
    version: String,
    extension: String
): String {
    val base = sha256Hex(url)
    val suffix = version.trim()
        .takeIf { it.isNotEmpty() }
        ?.let { "-" + sha256Hex(it).take(VERSION_SUFFIX_LENGTH) }
        .orEmpty()
    return "$base$suffix.$extension"
}

/**
 * Whether [fileName] is a **superseded** cache entry for [url] — same URL, different version.
 *
 * Without this the directory grows by a full catalog (~16 MB) every time the furniture catalog is
 * re-seeded, since a new version writes a new file and nothing removes the old one. The URL hash is
 * the prefix precisely so the old entries are findable.
 *
 * Deliberately conservative: it never reports the current file, never touches an in-flight
 * `.download` temp file, and never matches an entry for a different URL.
 */
fun isSupersededCacheEntry(
    fileName: String,
    url: String,
    currentFileName: String
): Boolean {
    if (fileName == currentFileName) return false
    if (fileName.endsWith(DOWNLOAD_SUFFIX)) return false
    val base = sha256Hex(url)
    if (!fileName.startsWith(base)) return false
    // Guard against a hash that is a prefix of a longer, unrelated hash: what follows the base must
    // be either the version separator or the extension dot, never more hex.
    val rest = fileName.removePrefix(base)
    return rest.startsWith("-") || rest.startsWith(".")
}

private const val VERSION_SUFFIX_LENGTH = 12
private const val DOWNLOAD_SUFFIX = ".download"

private fun sha256Hex(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    return buildString(digest.size * 2) {
        digest.forEach { append("%02x".format(it.toInt() and 0xFF)) }
    }
}
