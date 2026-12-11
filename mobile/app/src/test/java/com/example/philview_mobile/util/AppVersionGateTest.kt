package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * QA #20: the hard update gate. Every case that is not "the server said the minimum is above this
 * build" must ALLOW -- the gate may never lock anyone out because its own config could not be read.
 */
class AppVersionGateTest {

    private fun config(
        min: Any? = 21L,
        latest: Any? = 21L,
        latestName: Any? = "1.10.3",
        url: Any? = "https://downloads.philview.org/philview-1.10.3.apk",
        message: Any? = "Philview 1.10.3 fixes Philip. Please update."
    ): Map<String, Any?> = mapOf(
        "minSupportedVersionCode" to min,
        "latestVersionCode" to latest,
        "latestVersionName" to latestName,
        "downloadUrl" to url,
        "message" to message
    )

    // --- The decision ---

    @Test
    fun `a build below the minimum is blocked`() {
        val parsed = parseAndroidAppConfig(config(min = 21L))
        assertEquals(AppVersionGateDecision.BLOCK, decideAppVersionGate(20L, parsed))
    }

    @Test
    fun `a build at or above the minimum is allowed`() {
        val parsed = parseAndroidAppConfig(config(min = 21L))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(21L, parsed))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(22L, parsed))
    }

    @Test
    fun `a missing or unreadable config allows`() {
        // No document, or a read Firestore refused (the repository passes null for both).
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(20L, null))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(20L, parseAndroidAppConfig(null)))
    }

    // --- A seeding mistake must never become a download loop ---

    @Test
    fun `the published latest build is never blocked, even under a minimum above it`() {
        // Seeded min 22 against a published latest of 21: the person who downloads 21 must get in.
        val misSeeded = parseAndroidAppConfig(config(min = 22L, latest = 21L))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(21L, misSeeded))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(23L, misSeeded))
        // installed == latest == min is the ordinary "you are up to date" case.
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(21L, parseAndroidAppConfig(config(min = 21L, latest = 21L))))
    }

    @Test
    fun `a minimum above the latest still moves older builds on`() {
        // It behaves as if the minimum were the latest: 20 is blocked, and the 21 it downloads passes.
        val misSeeded = parseAndroidAppConfig(config(min = 22L, latest = 21L))
        assertEquals(AppVersionGateDecision.BLOCK, decideAppVersionGate(20L, misSeeded))
    }

    @Test
    fun `with no latest on record only the minimum decides`() {
        val noLatest = parseAndroidAppConfig(config(min = 21L, latest = null))
        assertEquals(AppVersionGateDecision.BLOCK, decideAppVersionGate(20L, noLatest))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(21L, noLatest))
    }

    @Test
    fun `there is no reminder tier -- a build between the minimum and the latest sees nothing`() {
        // Bench, 2026-10-01: a hard block only. The gate has two outcomes, and a seed of min 21 /
        // latest 22 shows a v21 phone nothing at all; `latestVersionCode` only ever exempts.
        assertEquals(
            listOf(AppVersionGateDecision.ALLOW, AppVersionGateDecision.BLOCK),
            AppVersionGateDecision.values().toList()
        )
        val newerPublished = parseAndroidAppConfig(config(min = 21L, latest = 22L))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(21L, newerPublished))
    }

    // --- Offline: only the server moves the gate ---

    private fun server(data: Map<String, Any?>?) = AndroidAppConfigRead(parseAndroidAppConfig(data), isFromCache = false)
    private fun cached(data: Map<String, Any?>?) = AndroidAppConfigRead(parseAndroidAppConfig(data), isFromCache = true)

    @Test
    fun `a cold start offline allows -- the cache alone never starts a block`() {
        val gate = gateConfigAfter(current = null, read = cached(config(min = 99L)))
        assertNull(gate)
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(20L, gate))
    }

    @Test
    fun `the server's answer blocks`() {
        val gate = gateConfigAfter(current = null, read = server(config(min = 21L)))
        assertEquals(AppVersionGateDecision.BLOCK, decideAppVersionGate(20L, gate))
    }

    @Test
    fun `dropping the connection does not lift a block the server confirmed`() {
        // Firestore re-emits the same document marked as cached when the connection drops.
        val blocked = gateConfigAfter(current = null, read = server(config(min = 21L)))
        val offline = gateConfigAfter(current = blocked, read = cached(config(min = 21L)))
        assertEquals(AppVersionGateDecision.BLOCK, decideAppVersionGate(20L, offline))
        // ...nor does a cache that has lost the document.
        assertEquals(AppVersionGateDecision.BLOCK, decideAppVersionGate(20L, gateConfigAfter(blocked, cached(null))))
    }

    @Test
    fun `the server lowering or deleting the minimum lifts the block`() {
        val blocked = gateConfigAfter(current = null, read = server(config(min = 21L)))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(20L, gateConfigAfter(blocked, server(config(min = 20L)))))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(20L, gateConfigAfter(blocked, server(null))))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(20L, gateConfigAfter(blocked, server(config(min = "21")))))
    }

    @Test
    fun `an unknown installed version allows`() {
        val parsed = parseAndroidAppConfig(config(min = 99L))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(null, parsed))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(0L, parsed))
        assertEquals(AppVersionGateDecision.ALLOW, decideAppVersionGate(-1L, parsed))
    }

    // --- Malformed minimums are not rules ---

    @Test
    fun `a malformed minimum yields no config, so nobody is blocked`() {
        listOf<Any?>(null, "21", 0L, -5L, 20.5, Double.NaN, Double.POSITIVE_INFINITY, true, listOf(21L))
            .forEach { bad ->
                assertNull("minimum $bad should not parse", parseAndroidAppConfig(config(min = bad)))
            }
        assertNull(parseAndroidAppConfig(emptyMap()))
    }

    @Test
    fun `a whole-valued double from JavaScript is a version code`() {
        val parsed = parseAndroidAppConfig(config(min = 21.0))
        assertEquals(21L, parsed?.minSupportedVersionCode)
        assertEquals(AppVersionGateDecision.BLOCK, decideAppVersionGate(20L, parsed))
    }

    @Test
    fun `an Int minimum is read too`() {
        assertEquals(21L, parseAndroidAppConfig(config(min = 21))?.minSupportedVersionCode)
    }

    @Test
    fun `the display fields are optional and a bad one never cancels the gate`() {
        val parsed = parseAndroidAppConfig(
            config(min = 21L, latest = "x", latestName = "   ", url = 42, message = null)
        )
        assertNotNull(parsed)
        assertEquals(21L, parsed!!.minSupportedVersionCode)
        assertNull(parsed.latestVersionCode)
        assertNull(parsed.latestVersionName)
        assertNull(parsed.downloadUrl)
        assertNull(parsed.message)
        assertEquals(AppVersionGateDecision.BLOCK, decideAppVersionGate(20L, parsed))
    }

    @Test
    fun `the display fields are read and trimmed`() {
        val parsed = parseAndroidAppConfig(config(latestName = " 1.10.3 ", url = " https://x.example/a.apk "))!!
        assertEquals(21L, parsed.latestVersionCode)
        assertEquals("1.10.3", parsed.latestVersionName)
        assertEquals("https://x.example/a.apk", parsed.downloadUrl)
    }

    // --- Where the Download button goes ---

    @Test
    fun `the download button opens the config's https link`() {
        val url = "https://downloads.philview.org/philview-1.10.3.apk"
        assertEquals(url, resolveUpdateDownloadUrl(url))
    }

    @Test
    fun `no usable link falls back to the free web address`() {
        listOf(null, "", "   ", "http://insecure.example/a.apk", "philview.org", "https://", "https://a b.apk", "javascript:alert(1)")
            .forEach { bad -> assertEquals("for '$bad'", "https://philview-web--philview-f38b8.asia-southeast1.hosted.app", resolveUpdateDownloadUrl(bad)) }
        assertEquals(APP_UPDATE_FALLBACK_URL, "https://philview-web--philview-f38b8.asia-southeast1.hosted.app")
    }

    @Test
    fun `a missing message gets the default sentence`() {
        assertEquals(APP_UPDATE_DEFAULT_MESSAGE, resolveUpdateMessage(null))
        assertEquals(APP_UPDATE_DEFAULT_MESSAGE, resolveUpdateMessage("  "))
        assertEquals("Update, please.", resolveUpdateMessage(" Update, please. "))
    }

    // --- The contract and the wiring, by source text (no seam inside a composable) ---

    @Test
    fun `the field names are the web repo's contract`() {
        assertEquals("minSupportedVersionCode", AndroidAppConfigFields.MIN_SUPPORTED_VERSION_CODE)
        assertEquals("latestVersionCode", AndroidAppConfigFields.LATEST_VERSION_CODE)
        assertEquals("latestVersionName", AndroidAppConfigFields.LATEST_VERSION_NAME)
        assertEquals("downloadUrl", AndroidAppConfigFields.DOWNLOAD_URL)
        assertEquals("message", AndroidAppConfigFields.MESSAGE)
    }

    @Test
    fun `the repository reads appConfig android and reports the cache flag`() {
        val source = sourceOf("data/FirestoreRepository.kt")
        assertTrue(source.contains("\"appConfig\""))
        assertTrue(source.contains("\"android\""))
        assertTrue(source.contains("parseAndroidAppConfig(snapshot?.data)"))
        assertTrue(source.contains("isFromCache = snapshot?.metadata?.isFromCache ?: true"))
        assertTrue("the server confirmation is only delivered with INCLUDE", source.contains("MetadataChanges.INCLUDE"))
    }

    @Test
    fun `the gate sits above sign-in in PhilviewApp`() {
        val source = sourceOf("ui/navigation/PhilviewApp.kt")
        val gate = source.indexOf("UpdateRequiredScreen(")
        val signIn = source.indexOf("AuthScreen(onLogin")
        val spinner = source.indexOf("if (isCheckingAuth)")
        assertTrue("UpdateRequiredScreen is not rendered from PhilviewApp", gate >= 0)
        assertTrue("the update gate must be decided before the auth spinner", gate < spinner)
        assertTrue("the update gate must be decided before sign-in", gate < signIn)
    }

    // --- The build that carries the gate must be distinguishable from the broken ones ---

    /** v1.10.2: the last APK built against the dead hosted.app host (660adee moved it to philview.org). */
    private val lastDeadHostVersionCode = 20L

    @Test
    fun `this build's versionCode is above every dead-host build`() {
        // A gate-carrying APK still reporting 20 would be blocked by the very minimum (21) that retires
        // the broken builds -- and its Download button would fetch the same versionCode again.
        val gradle = File(System.getProperty("user.dir") ?: ".", "build.gradle.kts")
        assertTrue("build.gradle.kts not found at ${gradle.absolutePath}", gradle.exists())
        val match = Regex("""(?m)^\s*versionCode\s*=\s*(\d+)\s*$""").find(gradle.readText())
        assertNotNull("no versionCode in build.gradle.kts", match)
        val versionCode = match!!.groupValues[1].toLong()
        assertTrue("versionCode $versionCode must be above $lastDeadHostVersionCode", versionCode > lastDeadHostVersionCode)
        // ...and at least the fixture's latest, which is what the first fixed release is seeded as.
        val fixtureLatest = parseAndroidAppConfig(config())!!.latestVersionCode!!
        assertTrue("versionCode $versionCode is below the seeded latest $fixtureLatest", versionCode >= fixtureLatest)
    }

    private fun sourceOf(relative: String): String {
        val f = File(
            System.getProperty("user.dir") ?: ".",
            "src/main/java/com/example/philview_mobile/$relative"
        )
        assertTrue("$relative not found at ${f.absolutePath}", f.exists())
        return f.readText()
    }
}
