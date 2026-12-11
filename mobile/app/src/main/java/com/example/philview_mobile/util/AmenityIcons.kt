package com.example.philview_mobile.util

/**
 * One pictogram per amenity category, for the map markers.
 *
 * ## These are the SAME path strings web uses
 *
 * Web's `src/lib/amenityIcons.ts` holds the identical geometry, drawn in a 24x24 viewBox with a
 * stroke width of 2. Sharing the path data rather than picking a Material icon per category is
 * deliberate: it is the only way the two platforms can be *checked* to draw the same mark. A
 * Material icon that "looks like a hospital" and an SVG that "looks like a hospital" cannot be
 * compared by any test, and would drift the first time either side was re-styled.
 *
 * There is **no build-time link** between the two files -- the tests on each side are the link, the
 * same arrangement as `PasswordPolicy.kt`/`passwordPolicy.ts` and `LotPlanGeoref.kt`. **Change one,
 * change the other in the same pass.**
 *
 * ## Why every shape is a path, including the circles
 *
 * Web's cart icon uses two `<circle>` elements. `androidx.core.graphics.PathParser` only
 * understands SVG **path** data, so those circles are written here as arc pairs. That conversion is
 * exact, not an approximation: `<circle cx r>` is `M(cx-r),cy a r,r 0 1,0 2r,0 a r,r 0 1,0 -2r,0`.
 * Web keeps the `<circle>` form because it is more readable there; the rendered mark is the same.
 *
 * ## The glyph is NOT replaced by this
 *
 * `amenityStyle().glyph` stays the accessible name and the marker title. A pictogram alone is a
 * guess at marker size -- a church spire and a school roof are genuinely hard to tell apart -- so
 * meaning must never depend on the picture alone, the same rule the status swatch follows.
 */
object AmenityIcons {

    /** SVG path data per category, in a 24x24 viewBox. Mirrors web's `AMENITY_CATEGORY_ICON`. */
    private val PATHS: Map<String, String> = mapOf(
        "Mall/Supermarket" to
            "M7,21 a1,1 0 1,0 2,0 a1,1 0 1,0 -2,0 " +
            "M18,21 a1,1 0 1,0 2,0 a1,1 0 1,0 -2,0 " +
            "M2.05,2.05 h2 l2.66,12.42 a2,2 0 0 0 2,1.58 h9.78 a2,2 0 0 0 1.95,-1.57 l1.65,-7.43 H5.12",
        "Hospital" to "M12,6 V18 M6,12 H18",
        "School/University" to
            "M22,10 v6 M2,10 l10,-5 10,5 -10,5 z M6,12 v5 c3,2.5 9,2.5 12,0 v-5",
        "Food and Dining" to
            "M3,2 v7 a2,2 0 0 0 2,2 h1 a2,2 0 0 0 2,-2 V2 M6,11 v11 M18,2 v20 M18,9 h3 V2 a4,4 0 0 0 -3,3.9 V9 z",
        "Drugstore" to
            "M10.5,20.5 l10,-10 a4.95,4.95 0 1 0 -7,-7 l-10,10 a4.95,4.95 0 1 0 7,7 Z M8.5,8.5 l7,7",
        "Convenience Store" to
            "M2,7 l4.4,-4.4 a2,2 0 0 1 1.4,-0.6 h8.4 a2,2 0 0 1 1.4,0.6 L22,7 " +
            "M4,12 v8 a2,2 0 0 0 2,2 h12 a2,2 0 0 0 2,-2 v-8 M2,7 h20",
        "Amenities" to "M12,2 L5,13 h4 v9 h6 v-9 h4 z",
        "Road/Highway" to "M4,22 V2 M20,22 V2 M12,6 V2 M12,14 v-4 M12,22 v-4",
        "Bank/ATM" to
            "M3,22 h18 M6,18 v-7 M10,18 v-7 M14,18 v-7 M18,18 v-7 M12,2 l-9,6 h18 z",
        "Church" to "M12,2 v7 M9,5 h6 M4,22 V12 l8,-5 8,5 v10 M9.5,22 v-5 h5 v5",
        "Gas Station" to
            "M3,22 V4 a2,2 0 0 1 2,-2 h6 a2,2 0 0 1 2,2 v18 M2,22 h12 M6,8 h6 " +
            "M17,10 v6 a2,2 0 0 0 4,0 V9 l-3,-3",
        "Airport" to
            "M17.8,19.2 L16,11 l3.5,-3.5 a2.1,2.1 0 0 0 -3,-3 L13,8 4.8,6.2 " +
            "a1,1 0 0 0 -0.9,1.7 l4.6,3.1 -2,2 H4 l-1,1 3,1.5 L7.5,21 l1,-1 v-2.5 l2,-2 " +
            "3.1,4.6 a1,1 0 0 0 1.7,-0.9 z",
        "Police Station" to "M12,22 s8,-4 8,-10 V5 l-8,-3 -8,3 v7 c0,6 8,10 8,10 z",
        // Lucide `dumbbell` (lucide-react 0.475.0). Web's separate <path>s that open with a
        // RELATIVE `m` are written with an absolute `M` here: joined into one string, a relative
        // move would be measured from the previous subpath's end instead of from the origin.
        "Gym" to
            "M14.4,14.4 L9.6,9.6 " +
            "M18.657,21.485 a2,2 0 1 1 -2.829,-2.828 l-1.767,1.768 a2,2 0 1 1 -2.829,-2.829 " +
            "l6.364,-6.364 a2,2 0 1 1 2.829,2.829 l-1.768,1.767 a2,2 0 1 1 2.828,2.829 z " +
            "M21.5,21.5 l-1.4,-1.4 M3.9,3.9 L2.5,2.5 " +
            "M6.404,12.768 a2,2 0 1 1 -2.829,-2.829 l1.768,-1.767 a2,2 0 1 1 -2.828,-2.829 " +
            "l2.828,-2.828 a2,2 0 1 1 2.829,2.828 l1.767,-1.768 a2,2 0 1 1 2.829,2.829 z",
        // Lucide `flame` (lucide-react 0.475.0).
        "Fire Station" to
            "M8.5,14.5 A2.5,2.5 0 0 0 11,12 c0,-1.38 -0.5,-2 -1,-3 -1.072,-2.143 -0.224,-4.054 2,-6 " +
            "0.5,2.5 2,4.9 4,6.5 2,1.6 3,3.5 3,5.5 a7,7 0 1 1 -14,0 c0,-1.153 0.433,-2.294 1,-3 " +
            "a2.5,2.5 0 0 0 2.5,2.5 z"
    )

    /** A plain map pin, for a category nobody has drawn yet. Mirrors `AMENITY_FALLBACK_ICON`. */
    const val FALLBACK_PATH: String =
        "M20,10 c0,6 -8,12 -8,12 s-8,-6 -8,-12 a8,8 0 0 1 16,0 z " +
            "M9,10 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0"

    /** The viewBox every path above is drawn in. Callers scale from this. */
    const val VIEWPORT: Float = 24f

    fun pathData(category: String): String = PATHS[category] ?: FALLBACK_PATH

    /** Categories with a drawn icon, for the test that pins this against the style map. */
    fun categories(): Set<String> = PATHS.keys
}
