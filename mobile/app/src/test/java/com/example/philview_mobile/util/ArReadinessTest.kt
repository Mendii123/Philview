package com.example.philview_mobile.util

import com.google.ar.core.ArCoreApk.Availability
import org.junit.Assert.assertEquals
import org.junit.Test

class ArReadinessTest {
    @Test
    fun everyAvailabilityMapsToWhatTheCustomerIsTold() {
        assertEquals(ArReadiness.READY, arReadinessOf(Availability.SUPPORTED_INSTALLED))
        assertEquals(ArReadiness.NEEDS_INSTALL, arReadinessOf(Availability.SUPPORTED_APK_TOO_OLD))
        assertEquals(ArReadiness.NEEDS_INSTALL, arReadinessOf(Availability.SUPPORTED_NOT_INSTALLED))
        assertEquals(ArReadiness.UNSUPPORTED, arReadinessOf(Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE))
        assertEquals(ArReadiness.CHECKING, arReadinessOf(Availability.UNKNOWN_CHECKING))
        assertEquals(ArReadiness.UNKNOWN, arReadinessOf(Availability.UNKNOWN_ERROR))
        assertEquals(ArReadiness.UNKNOWN, arReadinessOf(Availability.UNKNOWN_TIMED_OUT))
    }
}
