package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class AppVersionTest {

    @Test
    fun `the label carries the installed version name`() {
        assertEquals("Version 1.10.2", appVersionLabel("1.10.2"))
    }

    @Test
    fun `an emulator build says so`() {
        assertEquals("Version 1.10.2-emulator", appVersionLabel("1.10.2-emulator"))
    }

    @Test
    fun `an unreadable or blank version name leaves the line out`() {
        assertNull(appVersionLabel(null))
        assertNull(appVersionLabel(""))
        assertNull(appVersionLabel("   "))
    }

    @Test
    fun `profile no longer hard-codes a version`() {
        // QA #17: "Version 1.0.0" was shown on every build through v1.10.2.
        val f = File(
            System.getProperty("user.dir") ?: ".",
            "src/main/java/com/example/philview_mobile/ui/screens/ProfileScreen.kt"
        )
        assertTrue("ProfileScreen.kt not found at ${f.absolutePath}", f.exists())
        val source = f.readText()
        assertFalse(Regex("\"Version \\d").containsMatchIn(source))
        assertTrue(source.contains("appVersionLabel(installedVersionName)"))
    }
}
