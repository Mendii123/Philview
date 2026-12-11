package com.example.philview_mobile.util

/**
 * QA #20 (Android half): the "Please update Philview" gate.
 *
 * Every APK up to v1.10.2 called a web host that had answered 404 since about 2026-09-14, so Philip,
 * quotation responses and staff notifications were broken on every installed copy -- and nothing in
 * the app could tell the customer to update, because no version check existed anywhere. This is that
 * check. **Bench's decision (2026-10-01): a HARD block below the minimum**, not a dismissable note.
 *
 * ## The contract is owned by the web repo
 *
 * Firestore `appConfig/android`, readable before sign-in and written only by the web repo's Admin
 * script (the `legalDocuments` arrangement: public read, `allow write: if false`):
 * - `minSupportedVersionCode` -- an installed `versionCode` below this is blocked
 * - `latestVersionCode` -- the published APK's real `versionCode`; an installed build at or above it
 *   is never blocked, whatever the minimum says (see [decideAppVersionGate]). **That exemption is
 *   its only use**
 * - `latestVersionName` -- shown to the customer, never compared
 * - `downloadUrl` -- what the Download button opens
 * - `message` -- the sentence on the block screen
 *
 * **There is no reminder tier.** A build at or above the minimum but below `latestVersionCode` is
 * shown nothing -- no "a new version is available" note, dismissable or otherwise -- so seeding a
 * minimum below the latest nudges nobody. To move people on, raise the minimum. Text on the web side
 * that describes such a note describes something this app does not do.
 *
 * There is no build-time link between the two repos; these field names, and the tests on each side,
 * are the link.
 *
 * ## Release order -- getting it wrong locks out the fixed build
 *
 * 1. Publish an APK whose `versionCode` is ABOVE every broken build. v1.10.2 is 20, so the first gated
 *    build is 21 (`app/build.gradle.kts`; `AppVersionGateTest` fails if it drops to 20).
 * 2. Deploy the web repo's `firestore.rules` carrying the `appConfig` block.
 * 3. Only then write `appConfig/android`, with `latestVersionCode` set to that APK's real
 *    `versionCode` and `minSupportedVersionCode` no higher than it.
 *
 * Seeding the minimum before step 1 ships blocks every customer who updated, and their Download
 * button fetches the same `versionCode` again. [decideAppVersionGate] never blocks a build at or above
 * `latestVersionCode`, so an accurate `latestVersionCode` limits the damage a wrong minimum can do.
 *
 * ## It fails OPEN, everywhere
 *
 * A missing document, a missing or malformed minimum, a read Firestore refuses (the rule not deployed
 * yet), a cold start with no connection (only the local cache answers), and a version the package
 * manager will not report all mean ALLOW. The gate exists to move people off a broken build; a gate that cannot be read
 * must never be the thing that locks a customer -- or a panel's demo phone -- out of a build that
 * works. Only a server-confirmed config with a usable minimum, and an installed version provably below
 * it, blocks.
 */

/** The `appConfig/android` field names -- the cross-repo contract above. */
object AndroidAppConfigFields {
    const val MIN_SUPPORTED_VERSION_CODE = "minSupportedVersionCode"
    const val LATEST_VERSION_CODE = "latestVersionCode"
    const val LATEST_VERSION_NAME = "latestVersionName"
    const val DOWNLOAD_URL = "downloadUrl"
    const val MESSAGE = "message"
}

/** Where the Download button goes when the config names no usable link. */
const val APP_UPDATE_FALLBACK_URL = "https://philview-web--philview-f38b8.asia-southeast1.hosted.app"

/** What the screen says when the config carries no message of its own. */
const val APP_UPDATE_DEFAULT_MESSAGE =
    "This version of Philview is no longer supported. Download the latest version to keep using the app."

data class AndroidAppConfig(
    val minSupportedVersionCode: Long,
    val latestVersionCode: Long? = null,
    val latestVersionName: String? = null,
    val downloadUrl: String? = null,
    val message: String? = null
)

enum class AppVersionGateDecision { ALLOW, BLOCK }

/**
 * `appConfig/android` as stored, or null when it cannot be trusted to block anyone.
 *
 * A missing document, or a minimum that is missing, zero or negative, a string, or a fractional
 * number, yields null -- an unreadable rule cannot block. The other fields are optional and only
 * displayed, so a bad one is dropped without cancelling the gate.
 */
fun parseAndroidAppConfig(data: Map<String, Any?>?): AndroidAppConfig? {
    if (data == null) return null
    val minimum = wholeNumber(data[AndroidAppConfigFields.MIN_SUPPORTED_VERSION_CODE])
        ?.takeIf { it > 0 }
        ?: return null
    return AndroidAppConfig(
        minSupportedVersionCode = minimum,
        latestVersionCode = wholeNumber(data[AndroidAppConfigFields.LATEST_VERSION_CODE])?.takeIf { it > 0 },
        latestVersionName = nonBlankText(data[AndroidAppConfigFields.LATEST_VERSION_NAME]),
        downloadUrl = nonBlankText(data[AndroidAppConfigFields.DOWNLOAD_URL]),
        message = nonBlankText(data[AndroidAppConfigFields.MESSAGE])
    )
}

/** One snapshot of `appConfig/android`: what it parsed to, and whether only the local cache said so. */
data class AndroidAppConfigRead(val config: AndroidAppConfig?, val isFromCache: Boolean)

/**
 * The config the gate acts on after [read] arrives, given the one it acted on before ([current]).
 *
 * **A cache-served snapshot is the offline case, and it can never START a block**: from a cold start
 * with no connection the gate stays at null (ALLOW), so an offline phone is never held at the door by
 * an old copy of the rule. **Nor can it LIFT one the server confirmed this session**, which is why
 * it keeps [current] rather than clearing it: Firestore re-emits the same data marked as cached the
 * moment the connection drops, and without this a blocked build would come back to life in
 * airplane mode and lock again on reconnecting. Only the server moves the gate either way.
 */
fun gateConfigAfter(current: AndroidAppConfig?, read: AndroidAppConfigRead): AndroidAppConfig? =
    if (read.isFromCache) current else read.config

/**
 * BLOCK only when both sides are known and the installed build is below the minimum. An unknown
 * installed version ([installedVersionCode] null or not positive) or no usable config allows.
 *
 * **A build at or above the config's own `latestVersionCode` is never blocked.** The only way out of
 * the block is downloading that latest build, so blocking someone who already has it is a download
 * loop with no exit -- the lockout a seeding mistake (a minimum above the published latest) would
 * otherwise cause. With that rule a minimum above the latest behaves as if it were the latest: older
 * builds are still moved on, and the build they download passes.
 */
fun decideAppVersionGate(installedVersionCode: Long?, config: AndroidAppConfig?): AppVersionGateDecision {
    if (installedVersionCode == null || installedVersionCode <= 0) return AppVersionGateDecision.ALLOW
    if (config == null) return AppVersionGateDecision.ALLOW
    val latest = config.latestVersionCode
    if (latest != null && installedVersionCode >= latest) return AppVersionGateDecision.ALLOW
    return if (installedVersionCode < config.minSupportedVersionCode) {
        AppVersionGateDecision.BLOCK
    } else {
        AppVersionGateDecision.ALLOW
    }
}

/**
 * The link the Download button opens: the config's own `downloadUrl` when it is a plain `https://`
 * link, otherwise [APP_UPDATE_FALLBACK_URL]. A blocked customer must always have somewhere to go, so a
 * blank, non-https or garbled value falls back rather than leaving a button that does nothing.
 */
fun resolveUpdateDownloadUrl(raw: String?): String {
    val url = raw?.trim().orEmpty()
    val isUsable = url.startsWith("https://", ignoreCase = true) &&
        url.length > "https://".length &&
        url.none { it.isWhitespace() }
    return if (isUsable) url else APP_UPDATE_FALLBACK_URL
}

/** The config's message, or [APP_UPDATE_DEFAULT_MESSAGE] when it has none. */
fun resolveUpdateMessage(raw: String?): String =
    raw?.trim()?.takeIf { it.isNotEmpty() } ?: APP_UPDATE_DEFAULT_MESSAGE

/**
 * Firestore hands integers back as `Long` and anything written from JavaScript may arrive as a
 * `Double`; a whole-valued double is accepted, a fraction is not a version code.
 */
private fun wholeNumber(raw: Any?): Long? = when (raw) {
    is Long -> raw
    is Int -> raw.toLong()
    is Short -> raw.toLong()
    is Byte -> raw.toLong()
    is Double, is Float -> {
        val value = (raw as Number).toDouble()
        if (value.isFinite() && value % 1.0 == 0.0 && value <= Long.MAX_VALUE.toDouble() &&
            value >= Long.MIN_VALUE.toDouble()
        ) {
            value.toLong()
        } else {
            null
        }
    }
    else -> null
}

private fun nonBlankText(raw: Any?): String? = (raw as? String)?.trim()?.takeIf { it.isNotEmpty() }
