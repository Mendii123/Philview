package com.example.philview_mobile.util

import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import java.util.Base64

/*
 * Whether a cached AR model may be served as-is, or must be checked against Storage first.
 *
 * **B69 -- why this exists.** The AR model cache keys purely on a SHA-256 of the URL and nothing
 * else, so a file re-uploaded to the **same** URL was undetectable and the old bytes were served
 * forever. That is not hypothetical: B68 re-uploaded all 22 property models on 2026-09-01, and on
 * 2026-09-03 a device was still rendering entries cached on 08-24 and 08-27. **A production fix
 * could not reach any install that had already opened the property**, and the only recovery was
 * clearing app data, which no customer will do.
 *
 * **B87 -- why it no longer asks the URL.** B69 answered with a conditional `HEAD` to the model's
 * URL, and that URL is the published Firebase **download-token** URL. B87 rotates those tokens so
 * the full-fidelity models stop being fetchable by anyone holding the public document. After a
 * rotation the `HEAD` returns 403, a 403 correctly meant "keep what you have" -- and so a cached
 * model could never again be seen as stale, and a re-upload would never reach a device that had
 * cached it. The question is now asked of the Storage object's **metadata**, read through the SDK
 * with the user's own session (`ModelSource.readObjectVersion`), which does not involve the token
 * at all. **No token URL is contacted for revalidation any more.** The *download* may still fall
 * back to the HTTP token URL (`downloadUrlToFile`); that is a separate door, see `ModelSource`.
 *
 * The validator is the object's `generation`, which Cloud Storage changes on every overwrite of the
 * object's bytes, with `md5Hash` alongside it so a re-upload of identical bytes is not a download.
 */

/**
 * What Storage says an object is right now -- the validator (B87).
 *
 * @property generation changes on every overwrite of the object's bytes; never blank
 * @property md5Hash base64 MD5 of the bytes, as Storage metadata reports it; absent for objects
 *   that carry no MD5 (composite uploads)
 */
data class ModelObjectVersion(val generation: String, val md5Hash: String?)

/** Builds a [ModelObjectVersion] from raw metadata fields; `null` when there is no generation. */
fun modelObjectVersionOf(generation: String?, md5Hash: String?): ModelObjectVersion? {
    val g = generation?.trim().orEmpty()
    if (g.isEmpty()) return null
    return ModelObjectVersion(generation = g, md5Hash = md5Hash?.trim()?.takeIf { it.isNotEmpty() })
}

/**
 * What sits beside a cache file.
 *
 * @property version the recorded Storage version, if any
 * @property hasLegacyETag whether a B69 `.etag` sidecar exists. **Its value is never compared with
 *   anything:** it was minted by the download endpoint behind the token URL, nothing documents how
 *   it maps onto `generation` or `md5Hash`, and asking that URL again is what B87 forbids. It only
 *   tells us the entry was checked against the server under B69, which is what lets it migrate
 *   without a download -- see [ModelRevalidationPlan.AdoptLegacyEntry].
 */
data class StoredModelValidator(val version: ModelObjectVersion?, val hasLegacyETag: Boolean)

sealed interface ModelRevalidationPlan {
    /** No usable cache entry -- fetch it normally. */
    data object Download : ModelRevalidationPlan

    /**
     * The URL does not name a Storage object (`ModelSource.storageObjectPath` returned `null`), so
     * the only way to ask whether it changed would be to contact the URL itself -- which carries
     * its own credential. Serve the cached file and ask nobody. Staleness is the lesser failure.
     */
    data object ServeCachedUnchecked : ModelRevalidationPlan

    /**
     * A cache entry exists but carries no validator of any kind.
     *
     * **This is B69's self-heal arm, unchanged by B87.** Every file cached before B69 has no stored
     * validator, so each is refetched exactly once and then gains one. It also catches an entry
     * whose validator could not be recorded after its download. If the refetch fails, the cached
     * file is still served -- a refetch is never a reason to show nothing.
     */
    data object RefetchUnconditional : ModelRevalidationPlan

    /**
     * A cache entry holding only a B69 `ETag` -- every install that ran an APK before this change.
     *
     * **One metadata read, and a download only if the bytes are provably different.** The cached
     * file is hashed once and compared with the object's `md5Hash`: equal proves it current, so its
     * `generation` is adopted with no download; unequal proves it stale. If it cannot be proven
     * either way (no `md5Hash`, or the file cannot be read) the entry is kept and the generation is
     * adopted, because it was verified against the server on every AR launch under B69, and
     * re-downloading every customer's whole model set on no evidence would be the costly failure.
     */
    data object AdoptLegacyEntry : ModelRevalidationPlan

    /** A cache entry with a recorded Storage version -- compare it with the current metadata. */
    data class Revalidate(val stored: ModelObjectVersion) : ModelRevalidationPlan
}

/**
 * Decides, before any network call, how a cache entry should be treated.
 *
 * @param hasUsableCacheFile whether a cache file exists and passed its GLB check
 * @param isStorageObject whether the URL resolves to a Storage object path
 * @param stored what is recorded beside the cache file
 */
fun planModelRevalidation(
    hasUsableCacheFile: Boolean,
    isStorageObject: Boolean,
    stored: StoredModelValidator
): ModelRevalidationPlan = when {
    !hasUsableCacheFile -> ModelRevalidationPlan.Download
    !isStorageObject -> ModelRevalidationPlan.ServeCachedUnchecked
    stored.version != null -> ModelRevalidationPlan.Revalidate(stored.version)
    stored.hasLegacyETag -> ModelRevalidationPlan.AdoptLegacyEntry
    else -> ModelRevalidationPlan.RefetchUnconditional
}

/** What to do with the cached bytes. */
enum class ModelRevalidationOutcome {
    /** Keep the cached bytes. */
    KEEP_CACHED,

    /** The object has changed -- replace the cache entry. */
    REPLACE_CACHED
}

/** Why -- one value per log line, so the field log says which rule fired. */
enum class ModelRevalidationReason {
    /** Metadata could not be read: offline, timed out, signed out, 403, 404. Keep. */
    METADATA_UNAVAILABLE,

    /** Same generation as recorded. Keep. */
    GENERATION_UNCHANGED,

    /** A new generation whose MD5 equals the recorded one -- identical bytes re-uploaded. Keep. */
    SAME_BYTES_NEW_GENERATION,

    /** A new generation with different or unknown bytes. Replace. */
    GENERATION_CHANGED,

    /** Legacy entry whose bytes hash to the object's `md5Hash`. Keep and adopt. */
    LEGACY_PROVEN_SAME,

    /** Legacy entry whose bytes hash to something else. Replace. */
    LEGACY_PROVEN_DIFFERENT,

    /** Legacy entry that could not be proven either way. Keep and adopt. */
    LEGACY_UNPROVEN
}

/**
 * @property record a version to write beside the cache file, when the decision establishes one
 */
data class ModelRevalidationDecision(
    val outcome: ModelRevalidationOutcome,
    val reason: ModelRevalidationReason,
    val record: ModelObjectVersion? = null
)

/**
 * Decides what to do with a cached file once its object's metadata has (or has not) been read.
 *
 * **`remote == null` means the metadata could not be read, for any reason, and always resolves to
 * [ModelRevalidationOutcome.KEEP_CACHED].** Serving a stale model beats showing nothing: the
 * customer may be standing in front of a property with no signal, and a freshness check that fails
 * closed turns a working offline AR session into a blank screen. A 403 or 404 from Storage is not
 * evidence that the cached model is wrong either.
 *
 * @param storedVersion the recorded version, or `null` for a legacy entry holding only a B69 ETag
 *   ([ModelRevalidationPlan.AdoptLegacyEntry])
 * @param remote the object's current version, or `null` if it could not be read
 * @param cachedFileMd5 hashes the cached file; called **only** to migrate a legacy entry, and only
 *   when there is an `md5Hash` to compare it with, so the steady state never reads the whole file
 */
fun resolveModelRevalidation(
    storedVersion: ModelObjectVersion?,
    remote: ModelObjectVersion?,
    cachedFileMd5: () -> String?
): ModelRevalidationDecision {
    if (remote == null) {
        return ModelRevalidationDecision(ModelRevalidationOutcome.KEEP_CACHED, ModelRevalidationReason.METADATA_UNAVAILABLE)
    }

    if (storedVersion != null) {
        if (storedVersion.generation == remote.generation) {
            return ModelRevalidationDecision(ModelRevalidationOutcome.KEEP_CACHED, ModelRevalidationReason.GENERATION_UNCHANGED)
        }
        if (sameDigest(storedVersion.md5Hash, remote.md5Hash)) {
            return ModelRevalidationDecision(
                ModelRevalidationOutcome.KEEP_CACHED,
                ModelRevalidationReason.SAME_BYTES_NEW_GENERATION,
                record = remote
            )
        }
        return ModelRevalidationDecision(ModelRevalidationOutcome.REPLACE_CACHED, ModelRevalidationReason.GENERATION_CHANGED)
    }

    // A legacy entry: prove it by content, never by the ETag (see StoredModelValidator).
    val remoteMd5 = remote.md5Hash
    val localMd5 = if (remoteMd5 != null) cachedFileMd5() else null
    return when {
        remoteMd5 == null || localMd5 == null -> ModelRevalidationDecision(
            ModelRevalidationOutcome.KEEP_CACHED,
            ModelRevalidationReason.LEGACY_UNPROVEN,
            record = remote
        )
        sameDigest(localMd5, remoteMd5) -> ModelRevalidationDecision(
            ModelRevalidationOutcome.KEEP_CACHED,
            ModelRevalidationReason.LEGACY_PROVEN_SAME,
            record = remote
        )
        else -> ModelRevalidationDecision(ModelRevalidationOutcome.REPLACE_CACHED, ModelRevalidationReason.LEGACY_PROVEN_DIFFERENT)
    }
}

/**
 * The version to record beside a file that has just been downloaded, or `null` to record none.
 *
 * The metadata is read **after** the download, so the object can change in between. A version is
 * therefore recorded only if nothing contradicts it: when both digests exist they must agree.
 * Recording a newer generation against older bytes would pin them as current until the next
 * upload; recording nothing costs one extra download next launch. The second is the safe direction.
 *
 * @param downloadedMd5 the downloaded file's base64 MD5, or `null` if it was not or could not be hashed
 */
fun validatorAfterDownload(remote: ModelObjectVersion?, downloadedMd5: String?): ModelObjectVersion? {
    if (remote == null) return null
    val remoteMd5 = remote.md5Hash
    if (remoteMd5 != null && downloadedMd5 != null && !sameDigest(downloadedMd5, remoteMd5)) return null
    return remote
}

/** The sidecar's text: `key=value` lines. Kept separate from the B69 `.etag` file on purpose. */
fun encodeModelObjectVersion(version: ModelObjectVersion): String = buildString {
    append(SIDECAR_GENERATION).append('=').append(version.generation).append('\n')
    version.md5Hash?.let { append(SIDECAR_MD5).append('=').append(it).append('\n') }
}

/**
 * Reads a sidecar written by [encodeModelObjectVersion]; `null` when there is no generation in it.
 * Splits each line on its **first** `=` only, because a base64 MD5 ends in `==`.
 */
fun parseModelObjectVersion(text: String?): ModelObjectVersion? {
    if (text.isNullOrBlank()) return null
    val fields = text.lineSequence()
        .map { it.trim() }
        .filter { it.contains('=') }
        .associate { it.substringBefore('=').trim() to it.substringAfter('=').trim() }
    return modelObjectVersionOf(fields[SIDECAR_GENERATION], fields[SIDECAR_MD5])
}

/**
 * The base64 MD5 of a file's bytes -- the encoding Storage metadata uses for `md5Hash` -- or `null`
 * if the file cannot be read. Never a digest of nothing: a missing file must not hash to the empty
 * digest and then "prove" something.
 */
fun md5Base64(file: File): String? = runCatching {
    if (!file.isFile) return null
    val digest = MessageDigest.getInstance("MD5")
    FileInputStream(file).use { input ->
        val buffer = ByteArray(MD5_BUFFER_BYTES)
        while (true) {
            val read = input.read(buffer)
            if (read == -1) break
            digest.update(buffer, 0, read)
        }
    }
    Base64.getEncoder().encodeToString(digest.digest())
}.getOrNull()

/** Base64 is case-sensitive, so only surrounding whitespace is forgiven. */
private fun sameDigest(a: String?, b: String?): Boolean {
    val left = a?.trim().orEmpty()
    val right = b?.trim().orEmpty()
    return left.isNotEmpty() && left == right
}

private const val SIDECAR_GENERATION = "generation"
private const val SIDECAR_MD5 = "md5"
private const val MD5_BUFFER_BYTES = 64 * 1024
