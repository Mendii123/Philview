package com.example.philview_mobile.ui.screens

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.rememberCoroutineScope
import com.example.philview_mobile.ui.components.NoticeTone
import com.example.philview_mobile.ui.components.OutlineButton
import com.example.philview_mobile.util.UpdateInstallStart
import com.example.philview_mobile.util.downloadUpdateApk
import com.example.philview_mobile.util.findDownloadedUpdate
import com.example.philview_mobile.util.startUpdateInstall
import kotlinx.coroutines.launch
import java.io.File
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PhilviewLogo
import com.example.philview_mobile.ui.components.PhilviewNotice
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.ui.theme.figure
import com.example.philview_mobile.util.AndroidAppConfig
import com.example.philview_mobile.util.resolveUpdateDownloadUrl
import com.example.philview_mobile.util.resolveUpdateMessage

/**
 * QA #20: the hard "Please update Philview" gate (Bench, 2026-10-01: block, do not merely remind).
 *
 * `PhilviewApp` draws this INSTEAD of the spinner, the sign-in screen and the whole app when
 * `decideAppVersionGate` says BLOCK, so there is nothing underneath to reach. It cannot be
 * dismissed: there is no close control, and the [BackHandler] below swallows the back gesture
 * rather than letting it fall through to anything. Home still leaves the app, and the gate is
 * waiting when the customer comes back -- leaving is not bypassing.
 *
 * The decision itself, and every reason it fails open, lives in `util/AppVersionGate.kt`.
 */
@Composable
fun UpdateRequiredScreen(config: AndroidAppConfig) {
    val context = LocalContext.current
    val installedVersionName = remember(context) { installedVersionNameOf(context) }
    val colorScheme = MaterialTheme.colorScheme
    val downloadUrl = resolveUpdateDownloadUrl(config.downloadUrl)
    // Set only when no app on the phone could open the link, so the customer is told where to go
    // instead of watching a button that does nothing.
    var couldNotOpenLink by remember { mutableStateOf(false) }
    // In-app update: download here, then Android's own one-tap "Update" prompt (util/AppUpdateInstall.kt).
    val scope = rememberCoroutineScope()
    var downloading by remember { mutableStateOf(false) }
    var progress by remember { mutableStateOf<Float?>(null) }
    var downloadedApk by remember {
        mutableStateOf(findDownloadedUpdate(context, readInstalledVersionCode(context)))
    }
    var updateNotice by remember { mutableStateOf<Pair<String, NoticeTone>?>(null) }

    fun install(apk: File) {
        updateNotice = when (startUpdateInstall(context, apk, readInstalledVersionCode(context))) {
            UpdateInstallStart.STARTED -> null
            UpdateInstallStart.NEEDS_PERMISSION ->
                "Allow Philview to install updates, then come back and tap Install update." to NoticeTone.Info
            UpdateInstallStart.NOT_AN_UPDATE -> {
                downloadedApk = null
                "The downloaded file is not a newer Philview. Use the browser link below." to NoticeTone.Error
            }
        }
    }

    BackHandler(enabled = true) {
        // Deliberately empty: a blocked build has nowhere behind this screen to go back to.
    }

    Surface(modifier = Modifier.fillMaxSize(), color = colorScheme.background) {
        BoxWithConstraints(modifier = Modifier.fillMaxSize().systemBarsPadding()) {
            // Scrolls, because an admin-written message at a large font scale can outgrow a small
            // screen; `heightIn(min = maxHeight)` keeps it centred whenever it does fit.
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .heightIn(min = maxHeight)
                    .padding(PhilviewSpacing.xl),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                PhilviewLogo(
                    onBackground = colorScheme.background,
                    modifier = Modifier.height(40.dp)
                )
                Spacer(modifier = Modifier.height(PhilviewSpacing.xl))
                PhilviewCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(PhilviewSpacing.lg),
                        verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.md)
                    ) {
                        Text(
                            text = "Please update Philview",
                            style = MaterialTheme.typography.headlineSmall,
                            color = colorScheme.onSurface,
                            modifier = Modifier.semantics { heading() }
                        )
                        Text(
                            text = resolveUpdateMessage(config.message),
                            style = MaterialTheme.typography.bodyMedium,
                            color = colorScheme.onSurfaceVariant
                        )
                        // Figures, so the two versions can be compared at a glance. Each line is
                        // left out rather than guessed when its value is unknown.
                        installedVersionName?.trim()?.takeIf { it.isNotEmpty() }?.let { name ->
                            Text(
                                text = "This phone: $name",
                                style = MaterialTheme.typography.bodySmall.figure(),
                                color = colorScheme.onSurfaceVariant
                            )
                        }
                        config.latestVersionName?.let { name ->
                            Text(
                                text = "Latest: $name",
                                style = MaterialTheme.typography.bodySmall.figure(),
                                color = colorScheme.onSurface
                            )
                        }
                    }
                }
                Spacer(modifier = Modifier.height(PhilviewSpacing.xl))
                val apk = downloadedApk
                PrimaryButton(
                    text = when {
                        downloading -> progress?.let { "Downloading ${(it * 100).toInt()}%" } ?: "Downloading…"
                        apk != null -> "Install update"
                        else -> "Update now"
                    },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !downloading,
                    onClick = {
                        if (apk != null) {
                            install(apk)
                        } else {
                            downloading = true
                            progress = null
                            updateNotice = null
                            scope.launch {
                                val file = runCatching {
                                    downloadUpdateApk(context, downloadUrl) { fraction ->
                                        scope.launch { progress = fraction }
                                    }
                                }.getOrNull()
                                downloading = false
                                if (file == null) {
                                    updateNotice = "The download failed. Check your connection and try " +
                                        "again, or use the browser link below." to NoticeTone.Error
                                } else {
                                    downloadedApk = file
                                    install(file)
                                }
                            }
                        }
                    },
                    leadingIcon = {
                        Icon(imageVector = Icons.Outlined.Download, contentDescription = null)
                        Spacer(modifier = Modifier.width(PhilviewSpacing.sm))
                    }
                )
                updateNotice?.let { (text, tone) ->
                    Spacer(modifier = Modifier.height(PhilviewSpacing.md))
                    PhilviewNotice(text = text, tone = tone)
                }
                Spacer(modifier = Modifier.height(PhilviewSpacing.md))
                OutlineButton(
                    text = "Download in the browser instead",
                    modifier = Modifier.fillMaxWidth(),
                    onClick = { couldNotOpenLink = !openDownloadLink(context, downloadUrl) }
                )
                Spacer(modifier = Modifier.height(PhilviewSpacing.sm))
                // The link itself, so it can be typed on another device if this one cannot open it.
                Text(
                    text = downloadUrl,
                    style = MaterialTheme.typography.labelSmall.figure(),
                    color = colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
                if (couldNotOpenLink) {
                    Spacer(modifier = Modifier.height(PhilviewSpacing.md))
                    PhilviewNotice(
                        text = "No app on this phone could open the link. Open it in a browser to " +
                            "download the update.",
                        tone = NoticeTone.Error
                    )
                }
            }
        }
    }
}

/** Opens [url] in whatever handles it (normally the browser); false when nothing can. */
private fun openDownloadLink(context: Context, url: String): Boolean = runCatching {
    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
}.isSuccess

/**
 * The installed package's `versionCode` (QA #20), or null when it cannot be read -- which the gate
 * treats as ALLOW. `longVersionCode` is API 28+, below this app's minSdk 29, so no fallback path.
 */
fun readInstalledVersionCode(context: Context): Long? =
    readInstalledPackageInfo(context)?.longVersionCode?.takeIf { it > 0 }

/** The installed package's `versionName`, shown on the update screen; null when unreadable. */
private fun installedVersionNameOf(context: Context): String? =
    readInstalledPackageInfo(context)?.versionName

private fun readInstalledPackageInfo(context: Context): PackageInfo? = runCatching {
    val packageManager = context.packageManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        packageManager.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0))
    } else {
        @Suppress("DEPRECATION")
        packageManager.getPackageInfo(context.packageName, 0)
    }
}.getOrNull()
