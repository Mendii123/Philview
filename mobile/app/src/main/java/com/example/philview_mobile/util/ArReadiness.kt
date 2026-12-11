package com.example.philview_mobile.util

import com.google.ar.core.ArCoreApk

/**
 * What the first-launch AR check (Bench 2026-10-21) tells the customer. A phone that "meets the
 * requirements" can still fail to find a floor when Google Play Services for AR is missing or out of
 * date, so the check asks ARCore itself and offers the install before anyone reaches Property AR.
 */
enum class ArReadiness { CHECKING, READY, NEEDS_INSTALL, UNSUPPORTED, UNKNOWN }

fun arReadinessOf(availability: ArCoreApk.Availability): ArReadiness = when (availability) {
    ArCoreApk.Availability.SUPPORTED_INSTALLED -> ArReadiness.READY
    ArCoreApk.Availability.SUPPORTED_APK_TOO_OLD,
    ArCoreApk.Availability.SUPPORTED_NOT_INSTALLED -> ArReadiness.NEEDS_INSTALL
    ArCoreApk.Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE -> ArReadiness.UNSUPPORTED
    ArCoreApk.Availability.UNKNOWN_CHECKING -> ArReadiness.CHECKING
    // UNKNOWN_ERROR / UNKNOWN_TIMED_OUT: no answer (often no network); never call that "unsupported".
    else -> ArReadiness.UNKNOWN
}
