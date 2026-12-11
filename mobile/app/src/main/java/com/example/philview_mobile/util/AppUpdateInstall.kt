package com.example.philview_mobile.util

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/*
 * In-app update (Bench, 2026-10-24: "people who already downloaded our app don't need to reinstall").
 * The update screen downloads the new APK itself and hands it to Android's installer, which shows its
 * one-tap "Update" prompt. The app stays installed and keeps its data, because every release since
 * v1.11.10 is signed with the same release key; Android refuses an APK signed with any other.
 */

private const val APK_MIME_TYPE = "application/vnd.android.package-archive"
private const val UPDATE_DIR = "updates" // must match res/xml/file_paths.xml
private const val UPDATE_FILE = "philview-update.apk"

/**
 * True when the downloaded file is THIS app at a HIGHER version. Null package or version means Android
 * could not read it as an APK (a truncated download, an HTML error page). An unknown installed version
 * accepts any readable build of this app, the same way the version gate fails open.
 */
fun isInstallableUpdate(
    archivePackage: String?,
    archiveVersionCode: Long?,
    ownPackage: String,
    installedVersionCode: Long?
): Boolean {
    if (archivePackage != ownPackage || archiveVersionCode == null) return false
    return installedVersionCode == null || archiveVersionCode > installedVersionCode
}

/**
 * Downloads [url] into the app's cache, reporting progress as a fraction (null while the size is
 * unknown). Written to a temporary name first, so a download cut short never looks complete.
 */
suspend fun downloadUpdateApk(context: Context, url: String, onProgress: (Float?) -> Unit): File =
    withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, UPDATE_DIR).apply { mkdirs() }
        val partial = File(dir, "$UPDATE_FILE.part")
        val target = File(dir, UPDATE_FILE)
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 20_000
            connection.readTimeout = 30_000
            if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode}")
            val total = connection.contentLengthLong.takeIf { it > 0 }
            var copied = 0L
            var reportedPercent = -1L
            onProgress(null)
            connection.inputStream.use { input ->
                partial.outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        output.write(buffer, 0, read)
                        copied += read
                        // Whole percents only: ~100 reports for the 129 MB APK, not one per 64 KB.
                        val percent = total?.let { copied * 100 / it } ?: continue
                        if (percent != reportedPercent) {
                            reportedPercent = percent
                            onProgress(percent / 100f)
                        }
                    }
                }
            }
            if (total != null && copied != total) throw IOException("Download incomplete")
            target.delete()
            if (!partial.renameTo(target)) throw IOException("Could not save the update")
            target
        } finally {
            connection.disconnect()
        }
    }

/**
 * A completed download from before, if it is still a newer build of this app. Needed because Android
 * KILLS the app when the customer grants "install unknown apps" (logcat: "REQUEST_INSTALL_PACKAGES
 * changed"), so the screen comes back fresh and would otherwise download 129 MB again. A file that is
 * no longer an update (the customer has since updated) is deleted here.
 */
fun findDownloadedUpdate(context: Context, installedVersionCode: Long?): File? {
    val apk = File(File(context.cacheDir, UPDATE_DIR), UPDATE_FILE).takeIf { it.isFile } ?: return null
    val archive = readArchiveInfo(context.packageManager, apk)
    if (isInstallableUpdate(archive?.packageName, archive?.longVersionCode, context.packageName, installedVersionCode)) {
        return apk
    }
    apk.delete()
    return null
}

enum class UpdateInstallStart { STARTED, NEEDS_PERMISSION, NOT_AN_UPDATE }

/**
 * Hands [apk] to Android's installer. The first time, Android requires the customer to allow this app
 * to install updates, so this opens that setting instead and the screen asks them to tap again.
 */
fun startUpdateInstall(context: Context, apk: File, installedVersionCode: Long?): UpdateInstallStart {
    val archive = readArchiveInfo(context.packageManager, apk)
    if (!isInstallableUpdate(archive?.packageName, archive?.longVersionCode, context.packageName, installedVersionCode)) {
        return UpdateInstallStart.NOT_AN_UPDATE
    }
    if (!context.packageManager.canRequestPackageInstalls()) {
        context.startActivity(
            Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        return UpdateInstallStart.NEEDS_PERMISSION
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apk)
    context.startActivity(
        Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, APK_MIME_TYPE)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    )
    return UpdateInstallStart.STARTED
}

private fun readArchiveInfo(packageManager: PackageManager, apk: File): PackageInfo? = runCatching {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        packageManager.getPackageArchiveInfo(apk.path, PackageManager.PackageInfoFlags.of(0))
    } else {
        @Suppress("DEPRECATION")
        packageManager.getPackageArchiveInfo(apk.path, 0)
    }
}.getOrNull()
