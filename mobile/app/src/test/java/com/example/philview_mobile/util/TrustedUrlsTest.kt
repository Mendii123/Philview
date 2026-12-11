package com.example.philview_mobile.util

import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class TrustedUrlsTest {

    @Test
    fun `accepts firebasestorage https urls`() {
        val url = parseTrustedModelUrl(
            "https://firebasestorage.googleapis.com/v0/b/example.appspot.com/o/properties%2Fp1%2Far%2Fwhole.glb?alt=media"
        )
        assertNotNull(url)
    }

    @Test
    fun `accepts storage googleapis https urls`() {
        val url = parseTrustedModelUrl("https://storage.googleapis.com/example-bucket/models/whole.glb")
        assertNotNull(url)
    }

    @Test
    fun `rejects non-https urls`() {
        val url = parseTrustedModelUrl("http://firebasestorage.googleapis.com/v0/b/x/o/y")
        assertNull(url)
    }

    @Test
    fun `rejects unknown hosts`() {
        val url = parseTrustedModelUrl("https://example.com/models/whole.glb")
        assertNull(url)
    }

    @Test
    fun `rejects urls with userinfo`() {
        val url = parseTrustedModelUrl("https://user:pass@storage.googleapis.com/bucket/models/whole.glb")
        assertNull(url)
    }

    @Test
    fun `rejects non-443 ports`() {
        val url = parseTrustedModelUrl("https://storage.googleapis.com:8443/bucket/models/whole.glb")
        assertNull(url)
    }
}

