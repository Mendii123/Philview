package com.example.philview_mobile.util

import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.firebase.storage.FirebaseStorage
import java.io.File
import java.net.URI
import java.net.URLDecoder
import java.util.concurrent.TimeUnit

/**
 * Where a property's AR model comes from, and the reason this exists at all.
 *
 * **B87.** The full-fidelity models were readable by anyone. Two independent doors:
 * `storage.rules` carried a blanket `allow read: if true`, and the Firebase **download token** is
 * published inside the publicly-readable `properties/{id}` document, which bypasses rules
 * entirely. Closing one alone achieves nothing.
 *
 * The rules door was closed on 2026-09-22 (a tokenless fetch of `ar/whole.glb` went 200 -> 403).
 * **The token door cannot close until this app stops needing the token**, because
 * `FirestoreRepository` reads `modelUrl`/`glbUrl`/`arModels.whole.url` straight out of that
 * document and both downloaders fetch those URLs over plain HTTP. Rotating the token before an APK
 * carrying this change has rolled out would simply break AR on every installed build.
 *
 * **So the ordering is fixed: code -> APK -> rotate.** The same ordering the legacy `furniture/`
 * collection needed, and for the same reason.
 *
 * ## What this changes
 *
 * A Storage object is fetched through the **Storage SDK**, which signs the request with the
 * user's own Firebase Auth session, so `storage.rules` applies and no download token is involved.
 * The object path is **parsed out of the URL already in the document and the token discarded** --
 * deliberately, because that needs no data migration and no production write. When the token is
 * finally rotated, nothing here has to move.
 *
 * **MIRRORED ON WEB** in `src/lib/modelPreview.ts` (`storageObjectPathFromUrl`,
 * `isProtectedModelPath`). Same parse, same rejections, same shape test. There is **no build-time
 * link** -- the tests on each side are the link, exactly as with `PasswordPolicy.kt`/
 * `passwordPolicy.ts` and `GlbValidation.kt`/`glbValidation.ts`. Change one, change the other in
 * the same pass.
 *
 * **This is NOT the security control.** The control is `storage.rules`. A caller who holds a valid
 * token can still fetch the object directly; what this removes is the app's *need* for one, which
 * is the precondition for taking the token away.
 */
object ModelSource {

    private const val TAG = "ModelSource"

    /** Generous: a cold fetch of a 15 MB model on a slow connection is legitimate. */
    private const val METADATA_TIMEOUT_SECONDS = 20L
    private const val DOWNLOAD_TIMEOUT_SECONDS = 180L

    /**
     * Revalidation blocks the AR model from appearing, and its failure is harmless (the cached
     * model is served), so it gets a much shorter leash than a download. The SDK itself retries a
     * network failure for up to two minutes; this is what stops a customer waiting that long.
     */
    private const val REVALIDATION_TIMEOUT_SECONDS = 10L

    /**
     * The Storage object path inside a Firebase download URL, with the download token discarded.
     *
     * Returns `null` for anything that is not a Firebase Storage download URL -- including a
     * `gs://` URI. A caller must treat `null` as *"not fetchable by path"*, never as an empty path:
     * an empty path handed to the SDK becomes a confusing failure a long way from here.
     */
    fun storageObjectPath(rawUrl: String?): String? {
        val raw = rawUrl?.trim().orEmpty()
        if (raw.isEmpty()) return null

        val uri = runCatching { URI(raw) }.getOrNull() ?: return null
        if (!"https".equals(uri.scheme, ignoreCase = true)) return null

        val host = uri.host?.lowercase() ?: return null
        if (host != "firebasestorage.googleapis.com" && host != "storage.googleapis.com") return null

        // .../v0/b/{bucket}/o/{percent-encoded object path}
        val path = uri.rawPath ?: return null
        val marker = "/o/"
        val at = path.indexOf(marker)
        if (at < 0) return null

        val encoded = path.substring(at + marker.length)
        if (encoded.isEmpty()) return null

        val decoded = runCatching { URLDecoder.decode(encoded, "UTF-8") }.getOrNull() ?: return null

        // A path that climbs is never legitimate here and would be handed straight to the bucket.
        if (decoded.isEmpty() || decoded.contains("..") || decoded.startsWith("/")) return null
        return decoded
    }

    /**
     * Whether an object path is one of the full-fidelity AR models -- the thing B87 is about.
     *
     * A path test rather than a key list because `arModels` already carries `whole` and
     * `floor_1..floor_3`, and a new key must be covered the day it is uploaded rather than the day
     * someone remembers to widen a list.
     */
    fun isProtectedModelPath(path: String?): Boolean {
        val p = path?.trim().orEmpty()
        return Regex("^properties/[^/]+/ar/[^/]+$").matches(p)
    }

    /**
     * Fetch a Storage object to `outFile` using the signed-in user's own credentials.
     *
     * Returns `false` -- never throws -- so a caller can fall back to its existing HTTP path. That
     * fallback is load-bearing while the download token is still published: a signed-out browser of
     * the catalogue, or a rules misconfiguration, degrades to the old behaviour instead of showing
     * no model at all.
     *
     * **The size cap is checked from metadata BEFORE the download**, because `getFile` streams
     * straight to disk and there is no Content-Length to trip on midway. That is the same cap the
     * HTTP path enforces; losing it here would make the SDK route the soft spot.
     */
    fun downloadViaStorage(objectPath: String, outFile: File, maxBytes: Long): Boolean {
        return runCatching {
            val ref = referenceFor(objectPath)

            val metadata = Tasks.await(ref.metadata, METADATA_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            val size = metadata.sizeBytes
            if (size > maxBytes) {
                Log.e(TAG, "storage: $objectPath is $size bytes, over the $maxBytes cap")
                return false
            }

            Tasks.await(ref.getFile(outFile), DOWNLOAD_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            outFile.length() > 0L
        }.getOrElse { error ->
            // The path, never the URL: a Storage download URL carries its credential in the query
            // string, which is the rule `redactUrl()` already enforces on the HTTP side.
            Log.w(TAG, "storage: $objectPath could not be fetched (${error.javaClass.simpleName}); falling back")
            false
        }
    }

    /**
     * The whole decision in one call: fetch through the SDK when this URL names a protected model,
     * otherwise report that the caller should use its own HTTP path.
     *
     * Kept here rather than duplicated at the two call sites, because they are already two copies
     * of a downloader and a third divergence is how one of them silently keeps needing the token.
     */
    fun tryAuthenticatedDownload(url: String, outFile: File, maxBytes: Long): Boolean {
        val objectPath = storageObjectPath(url) ?: return false
        if (!isProtectedModelPath(objectPath)) return false
        return downloadViaStorage(objectPath, outFile, maxBytes)
    }

    /**
     * The object's current version from its Storage **metadata** -- the AR cache's validator
     * (B87, see `util/ModelCacheRevalidation.kt`).
     *
     * Read through the SDK with the user's own session, so it keeps working after the published
     * download token is rotated -- which is the whole reason it exists: B69 asked the token URL
     * with a `HEAD`, and a rotated token turns that into a 403 that can never report "stale".
     *
     * Deliberately **not** limited to [isProtectedModelPath]: a furniture model's URL is a token
     * URL too, and every Storage path the AR viewer loads is readable by a signed-in user.
     *
     * Returns `null` -- never throws -- for any failure: offline, a timeout, signed out, 403, 404.
     * The caller must treat `null` as "keep the cached model", never as "stale".
     */
    fun readObjectVersion(objectPath: String): ModelObjectVersion? {
        return runCatching {
            val metadata = Tasks.await(
                referenceFor(objectPath).metadata,
                REVALIDATION_TIMEOUT_SECONDS,
                TimeUnit.SECONDS
            )
            modelObjectVersionOf(metadata.generation, metadata.md5Hash)
        }.getOrElse { error ->
            // The path, never the URL -- same rule as downloadViaStorage.
            Log.w(TAG, "storage: metadata for $objectPath unavailable (${error.javaClass.simpleName})")
            null
        }
    }

    /**
     * The one place an object path becomes a `StorageReference`. The download and the metadata
     * read go through it, so revalidation can never ask about a different object -- or bucket --
     * than the one the SDK download fetched. `ModelRevalidationSourceTest` pins that there is only
     * one.
     */
    private fun referenceFor(objectPath: String) =
        FirebaseStorage.getInstance().reference.child(objectPath)
}
