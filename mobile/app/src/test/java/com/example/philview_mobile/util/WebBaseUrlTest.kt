package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * QA #20: pins `philview_web_base_url`, the one host every backend call except the vision Space
 * goes to (`/api/mobile-agent`, `/api/respond-quotation`, `/api/notify-role`).
 *
 * Every APK up to v1.10.2 pointed at the App Hosting default domain
 * (`philview-web--philview-f38b8.asia-southeast1.hosted.app`). That domain was disabled around
 * 2026-09-14 and answers 404 with an HTML page, which `ChatbotScreen` cannot parse, so Philip fell
 * back to local keyword replies with no error, a customer's quotation accept/decline failed, and
 * staff notifications were silently never sent. Nothing failed at build time.
 *
 * 2026-11-23 (Bench): philview.org is a one-year domain and the platform must outlive it at no cost,
 * so the default domain was RE-ENABLED and is the app's host again from v1.11.42. It is free and lasts
 * as long as the Firebase project. philview.org keeps serving the same backend until it lapses.
 *
 * The value stays a string resource (DEVELOPER_GUIDE.md, Configuration & Secrets: `strings.xml` is the
 * single config surface), so it is read here as text, the way `TypographyFamilyTest` reads
 * `Type.kt`.
 */
class WebBaseUrlTest {

    private val moduleDir = File(System.getProperty("user.dir") ?: ".")

    private fun stringsXml(): String {
        val f = File(moduleDir, "src/main/res/values/strings.xml")
        assertTrue("strings.xml not found at ${f.absolutePath}", f.exists())
        return f.readText()
    }

    private fun stringResource(xml: String, name: String): String? =
        Regex("<string\\s+name=\"${Regex.escape(name)}\"\\s*>([^<]*)</string>")
            .find(xml)
            ?.groupValues
            ?.get(1)
            ?.trim()

    @Test
    fun `control - the reader finds a named string and nothing else`() {
        val xml = """
            <resources>
                <string name="other">https://example.com</string>
                <string name="philview_web_base_url">https://a.example</string>
            </resources>
        """.trimIndent()
        assertEquals("https://a.example", stringResource(xml, "philview_web_base_url"))
        assertNull(stringResource(xml, "missing_name"))
    }

    @Test
    fun `the web base url is the free App Hosting default domain`() {
        val url = stringResource(stringsXml(), "philview_web_base_url")
        assertEquals("https://philview-web--philview-f38b8.asia-southeast1.hosted.app", url)
    }

    @Test
    fun `the web base url is https with no trailing slash`() {
        // ChatbotScreen refuses a non-https base; every caller appends "/api/..." after trimEnd('/').
        val url = stringResource(stringsXml(), "philview_web_base_url").orEmpty()
        assertTrue("base url must be https: $url", url.startsWith("https://"))
        assertTrue("base url must not end with '/': $url", !url.endsWith("/"))
    }

    @Test
    fun `no main source sends a customer to the temporary philview org domain`() {
        // The domain lapses; the hosted.app address does not. Only the staff e-mail domain and the
        // web's stored lot-placeholder marker (a string compared against Firestore data) may name it.
        val main = File(moduleDir, "src/main")
        assertTrue("src/main not found at ${main.absolutePath}", main.isDirectory)
        val offenders = main.walkTopDown()
            .filter { it.isFile && (it.extension == "kt" || it.extension == "xml") }
            .filter { file -> file.readLines().any { line ->
                line.contains("https://philview.org") && !line.contains("/images/lot-placeholder.png") && !line.trimStart().startsWith("*")
            } }
            .map { it.relativeTo(main).path }
            .toList()
        assertTrue("still sends customers to philview.org: $offenders", offenders.isEmpty())
    }
}
