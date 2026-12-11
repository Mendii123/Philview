package com.example.philview_mobile.util

/**
 * The version line in Profile & Settings' footer (QA #17).
 *
 * It was the literal "Version 1.0.0" on every build, v1.10.2 included, so the one place a customer
 * or a panel could read "which build is this?" was wrong. `ProfileScreen` now passes the installed
 * package's real `versionName` (from `PackageManager`, so no Gradle `buildConfig` switch is needed),
 * which follows `app/build.gradle.kts` on every release and honestly carries the `-emulator` suffix
 * on emulator builds.
 *
 * Null when the name cannot be read or is blank: the line is then left out rather than showing a
 * version the app cannot vouch for.
 */
fun appVersionLabel(versionName: String?): String? =
    versionName?.trim()?.takeIf { it.isNotEmpty() }?.let { "Version $it" }
