package com.example.philview_mobile.data.editor

import android.content.Context
import android.net.Uri
import android.util.Log
import com.example.philview_mobile.util.GlbCheck
import com.example.philview_mobile.util.ModelSource
import com.example.philview_mobile.util.isSupersededCacheEntry
import com.example.philview_mobile.util.modelCacheFileName
import com.example.philview_mobile.util.parseTrustedModelUrl
import com.example.philview_mobile.util.readGlbCheck
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.FileChannel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class ModelBinaryCache(
    private val context: Context
) {
    suspend fun loadCachedFileUri(
        url: String,
        bucket: String,
        maxBytes: Long = DEFAULT_MAX_BYTES,
        version: String = ""
    ): String? = withContext(Dispatchers.IO) {
        val cached = ensureCachedFile(
            url = url,
            bucket = bucket,
            maxBytes = maxBytes,
            requireGlb = true,
            version = version
        ) ?: return@withContext null
        Uri.fromFile(cached).toString()
    }

    /**
     * Returns the local URI for [url] **only if it is already on disk and valid** -- never downloads.
     *
     * U13: the editor's launch path needs to answer "is this already local?" for ~200 catalog items
     * without paying a network request for the ones that are not. `loadCachedFileUri` cannot answer
     * that, because its whole contract is to fetch on a miss; calling it is what made the launch wait
     * on the entire catalog in the first place.
     *
     * A miss here is not a failure and must not be logged as one -- it is the normal answer for any
     * item the customer has not used yet, and the caller falls back to the remote URL, which Unity
     * streams perfectly well.
     */
    suspend fun peekCachedFileUri(
        url: String,
        bucket: String,
        maxBytes: Long = DEFAULT_MAX_BYTES,
        version: String = ""
    ): String? = withContext(Dispatchers.IO) {
        val cached = ensureCachedFile(
            url = url,
            bucket = bucket,
            maxBytes = maxBytes,
            requireGlb = true,
            version = version,
            allowDownload = false
        ) ?: return@withContext null
        Uri.fromFile(cached).toString()
    }

    suspend fun loadByteBuffer(
        url: String,
        bucket: String,
        maxBytes: Long = DEFAULT_MAX_BYTES,
        version: String = ""
    ): ByteBuffer? = withContext(Dispatchers.IO) {
        val cached = ensureCachedFile(
            url = url,
            bucket = bucket,
            maxBytes = maxBytes,
            requireGlb = true,
            version = version
        ) ?: return@withContext null
        mapReadOnly(cached)
    }

    suspend fun loadText(
        url: String,
        bucket: String,
        maxBytes: Long = DEFAULT_TEXT_MAX_BYTES
    ): String? = withContext(Dispatchers.IO) {
        // Deliberately NOT `requireGlb` -- this path caches the editor's JSON spec
        // (`PropertyEditorSpecDataSource`), and a GLB check here would reject every valid spec.
        val cached = ensureCachedFile(
            url = url,
            bucket = bucket,
            maxBytes = maxBytes,
            requireGlb = false
        ) ?: return@withContext null
        runCatching { cached.readText() }.getOrNull()
    }

    private fun ensureCachedFile(
        url: String,
        bucket: String,
        maxBytes: Long,
        requireGlb: Boolean,
        version: String = "",
        allowDownload: Boolean = true
    ): File? {
        if (url.isBlank()) return null
        val cacheDir = File(context.cacheDir, bucket).apply { mkdirs() }
        val extension = url.substringAfterLast('.', missingDelimiterValue = "bin")
            .substringBefore('?')
            .takeIf { it.length in 1..8 }
            ?: "bin"
        // B69: the key used to be the URL hash alone, so a model re-uploaded to the SAME url was
        // undetectable and the stale bytes were served forever -- which is how B68's fix failed to
        // reach devices that had already cached the broken models. The version comes from the
        // catalog row's `updatedAt`, which the app already reads, so this costs no network at all.
        // `ArViewerScreen` solves the same problem with a Storage metadata read per model (B87);
        // that is right for one property model and wrong for a 217-item pre-cache.
        val cacheFile = File(cacheDir, modelCacheFileName(url, version, extension))
        pruneSupersededEntries(cacheDir = cacheDir, url = url, currentFileName = cacheFile.name)
        if (cacheFile.exists() && cacheFile.length() in 1..maxBytes) {
            if (!requireGlb) return cacheFile
            when (val check = readGlbCheck(cacheFile, maxBytes)) {
                is GlbCheck.Valid -> return cacheFile
                // Validate on cache HIT, not only after download. Without this a single bad
                // response is permanent -- nothing else evicts this directory -- so the editor
                // would keep loading the same non-model until someone cleared the app's cache.
                is GlbCheck.Rejected ->
                    Log.w(TAG, "cache: evicting ${cacheFile.name} - ${check.reason}")
            }
        }

        // U13: a peek stops here. Note this is placed AFTER the cache-hit branch above, so a peek
        // still gets the benefit of GLB validation and still evicts a corrupt entry -- it simply
        // does not go to the network to replace it.
        if (!allowDownload) return null

        runCatching { cacheFile.delete() }
        val tempFile = File(cacheDir, "${cacheFile.name}.download")
        runCatching { tempFile.delete() }
        if (!downloadUrlToFile(url = url, outFile = tempFile, maxBytes = maxBytes)) {
            runCatching { tempFile.delete() }
            return null
        }

        // Check before promoting the download into the cache, so a bad response never lands there.
        // The URL is deliberately not logged: some model URLs are signed and carry their credential
        // in the query string. The cache file name is a SHA-256 of the URL and leaks nothing.
        if (requireGlb) {
            val check = readGlbCheck(tempFile, maxBytes)
            if (check is GlbCheck.Rejected) {
                Log.e(TAG, "download: rejected ${cacheFile.name} - ${check.reason}")
                runCatching { tempFile.delete() }
                return null
            }
        }

        if (!tempFile.renameTo(cacheFile)) {
            runCatching {
                tempFile.copyTo(cacheFile, overwrite = true)
                tempFile.delete()
            }.getOrElse {
                runCatching { tempFile.delete() }
                return null
            }
        }
        return cacheFile.takeIf { it.length() in 1..maxBytes }
    }

    /**
     * Deletes cache entries for [url] left behind by an earlier version (B69).
     *
     * Without this the directory grows by a whole catalog — roughly 16 MB across 217 models — every
     * time the furniture catalog is re-seeded, because a new version writes a new file and nothing
     * removes the old one. Trading a permanent staleness bug for a permanent disk leak would not be
     * an improvement.
     *
     * Best-effort by design: a failure to delete a superseded file must never stop the current one
     * being served.
     */
    private fun pruneSupersededEntries(cacheDir: File, url: String, currentFileName: String) {
        runCatching {
            cacheDir.listFiles()?.forEach { file ->
                if (isSupersededCacheEntry(file.name, url, currentFileName)) {
                    if (file.delete()) {
                        Log.i(TAG, "cache: dropped superseded entry ${file.name}")
                    }
                }
            }
        }
    }

    private fun mapReadOnly(file: File): ByteBuffer? {
        return runCatching {
            FileInputStream(file).channel.use { channel ->
                channel.map(FileChannel.MapMode.READ_ONLY, 0, channel.size()).order(ByteOrder.LITTLE_ENDIAN)
            }
        }.getOrNull()
    }

    private fun downloadUrlToFile(
        url: String,
        outFile: File,
        maxBytes: Long
    ): Boolean {
        // B87: authenticated route first -- see the note on the same call in ArViewerScreen and
        // the header of `ModelSource`. Falls through to the HTTP path on any failure.
        if (ModelSource.tryAuthenticatedDownload(url, outFile, maxBytes)) {
            return true
        }

        var currentUrl = parseTrustedModelUrl(url) ?: return false
        repeat(MAX_REDIRECTS) {
            val connection = (currentUrl.openConnection() as? HttpURLConnection) ?: return false
            connection.connectTimeout = CONNECT_TIMEOUT_MS
            connection.readTimeout = READ_TIMEOUT_MS
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            try {
                connection.connect()
                val statusCode = connection.responseCode
                if (statusCode in 300..399) {
                    val redirect = connection.getHeaderField("Location") ?: return false
                    val resolved = runCatching { currentUrl.toURI().resolve(redirect) }.getOrNull() ?: return false
                    currentUrl = parseTrustedModelUrl(resolved.toString()) ?: return false
                    return@repeat
                }
                if (statusCode !in 200..299) return false
                if (connection.contentLengthLong > maxBytes) return false

                connection.inputStream.use { input ->
                    FileOutputStream(outFile).use { output ->
                        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                        var totalRead = 0L
                        while (true) {
                            val read = input.read(buffer)
                            if (read == -1) break
                            output.write(buffer, 0, read)
                            totalRead += read
                            if (totalRead > maxBytes) return false
                        }
                    }
                }
                return outFile.length() in 1..maxBytes
            } catch (_: Exception) {
                return false
            } finally {
                connection.disconnect()
            }
        }
        return false
    }


    private companion object {
        const val TAG = "PhilviewEditor"
        const val MAX_REDIRECTS = 4
        const val CONNECT_TIMEOUT_MS = 15_000
        const val READ_TIMEOUT_MS = 20_000
        const val DEFAULT_MAX_BYTES = 100L * 1024L * 1024L
        const val DEFAULT_TEXT_MAX_BYTES = 2L * 1024L * 1024L
    }
}
