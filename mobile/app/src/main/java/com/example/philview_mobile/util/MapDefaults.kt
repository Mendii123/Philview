package com.example.philview_mobile.util

/**
 * Where every Philview map opens.
 *
 * Malolos Heights Estate, Santor, Niugan, Malolos, Bulacan â€” the single subdivision this thesis
 * deployment covers. Coordinates resolved from Nominatim 2026-09-13, whose bounding box for the
 * estate is 14.8340328..14.8372549 / 120.8573907..120.8607485, roughly 360 m across. Zoom 16 is
 * chosen for that size: the estate takes a useful share of the viewport while the surrounding
 * roads and landmarks stay visible for orientation.
 *
 * **This replaced a Manila default.** `PropertiesScreen.kt` opened on 14.5995, 120.9842 at zoom
 * 11 â€” a regional view of the wrong province, and the exact same pair web's browse map used, so
 * both platforms were wrong in the same way. Web's accountant picker was a third origin again,
 * near Malolos but ~5.9 km west of the estate. One estate, one origin.
 *
 * **Mirrored in web's `src/lib/googleMapsLoader.ts` (`MALOLOS_HEIGHTS_CENTER` /
 * `MALOLOS_HEIGHTS_ZOOM`) with no build-time link** â€” the `PasswordPolicy.kt` /
 * `GlbValidation.kt` arrangement. Change one, change the other in the same pass, or the two
 * platforms open on different places again. `MapDefaultsTest` and web's `mapDefaults.test.ts`
 * pin each side; the tests are the link.
 *
 * Lives in `util/` rather than inside the screen so it is JVM-testable â€” a `private val` in a
 * Compose screen is not reachable by the unit suite, which is how the Manila pair went unnoticed.
 */
object MapDefaults {
    const val LATITUDE: Double = 14.8357025
    const val LONGITUDE: Double = 120.8592187
    const val ZOOM: Float = 16f

    /** Nominatim's bounding box for the estate, kept so a drifted centre is detectable. */
    const val MIN_LATITUDE: Double = 14.8340328
    const val MAX_LATITUDE: Double = 14.8372549
    const val MIN_LONGITUDE: Double = 120.8573907
    const val MAX_LONGITUDE: Double = 120.8607485
}
