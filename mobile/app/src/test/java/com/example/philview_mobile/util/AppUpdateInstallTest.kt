package com.example.philview_mobile.util

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The downloaded file is handed to Android's installer only when it is this app, and newer. Android
 * itself refuses a different signing key, so this guards the two things it would not: a wrong or
 * truncated file (no package info at all) and a stale `downloadUrl` that still serves an old build.
 */
class AppUpdateInstallTest {

    private val own = "com.example.philview_mobile"

    @Test
    fun `accepts this app at a higher version`() {
        assertTrue(isInstallableUpdate(own, 36L, ownPackage = own, installedVersionCode = 35L))
    }

    @Test
    fun `refuses the same or an older version`() {
        assertFalse(isInstallableUpdate(own, 35L, ownPackage = own, installedVersionCode = 35L))
        assertFalse(isInstallableUpdate(own, 34L, ownPackage = own, installedVersionCode = 35L))
    }

    @Test
    fun `refuses another app's package`() {
        assertFalse(isInstallableUpdate("com.evil.app", 99L, ownPackage = own, installedVersionCode = 35L))
    }

    @Test
    fun `refuses a file Android could not read as an APK`() {
        assertFalse(isInstallableUpdate(null, null, ownPackage = own, installedVersionCode = 35L))
        assertFalse(isInstallableUpdate(own, null, ownPackage = own, installedVersionCode = 35L))
    }

    @Test
    fun `accepts any readable newer build when the installed version is unknown`() {
        assertTrue(isInstallableUpdate(own, 36L, ownPackage = own, installedVersionCode = null))
    }
}
