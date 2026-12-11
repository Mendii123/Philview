package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * A4. The gate used to ask only whether the Unity player Activity class could be loaded, which is
 * true on **every** ABI — the Kotlin/Java classes ship regardless, only the `.so` is filtered. So
 * the check passed on x86_64, the launch proceeded, and Unity died on `libmain.so`.
 */
class UnityAvailabilityTest {

    @Test
    fun `both present means the editor can open`() {
        assertEquals(
            UnityAvailability.AVAILABLE,
            resolveUnityAvailability(isPlayerActivityPresent = true, hasUnityNativeLibrary = true)
        )
    }

    @Test
    fun `no activity class means the module was never bundled`() {
        assertEquals(
            UnityAvailability.MODULE_MISSING,
            resolveUnityAvailability(isPlayerActivityPresent = false, hasUnityNativeLibrary = false)
        )
    }

    /**
     * The case the old gate could not see, and the whole reason this function exists: the class is
     * there, the library is not.
     */
    @Test
    fun `activity class without its native library is an unsupported ABI, not a missing module`() {
        assertEquals(
            UnityAvailability.UNSUPPORTED_ABI,
            resolveUnityAvailability(isPlayerActivityPresent = true, hasUnityNativeLibrary = false)
        )
    }

    /**
     * A missing class outranks a missing library. Both are absent in this combination, and the
     * honest report is "this build has no Unity module" — telling someone their *device* is
     * unsupported would send them to buy a phone for a build problem.
     */
    @Test
    fun `a missing class is reported even when the library is missing too`() {
        assertEquals(
            UnityAvailability.MODULE_MISSING,
            resolveUnityAvailability(isPlayerActivityPresent = false, hasUnityNativeLibrary = true)
        )
    }

    @Test
    fun `only AVAILABLE opens the editor`() {
        assertTrue(UnityAvailability.AVAILABLE.canOpenEditor)
        assertFalse(UnityAvailability.MODULE_MISSING.canOpenEditor)
        assertFalse(UnityAvailability.UNSUPPORTED_ABI.canOpenEditor)
    }

    /**
     * Tripwire. The gate checks for the file that actually goes missing rather than inferring from
     * an ABI name, and the crash it prevents names this library specifically. If the Unity export
     * ever changes its entry library, this fails and the gate has to be revisited — silently
     * checking for a file that no longer exists would refuse the editor to every device.
     */
    @Test
    fun `the gate watches the library named in the crash`() {
        assertEquals("libmain.so", UNITY_PLAYER_NATIVE_LIBRARY)
    }
}
