package com.example.philview_mobile.util

/**
 * The nearby establishments PMDI listed for Malolos Heights Estate, placed on the ground.
 *
 * **Mirror of web's `src/lib/amenities.ts`. Copy the coordinates, never re-geocode them** — a second
 * geocoding pass would pick different branches and the two platforms would disagree about where
 * Jollibee is. `AmenitiesTest` pins this list; web's `amenities.test.ts` pins the same one, and
 * there is no build-time link between them, so **the tests on each side are the link** (the
 * `PasswordPolicy.kt` / `GlbValidation.kt` arrangement).
 *
 * ## Why the coordinates are committed rather than looked up
 *
 * Source: `Nearby Establishments and amenities.xlsx` — Category, Name and Distance, and **no
 * coordinates**. Each was geocoded once, offline, and the result committed: 25 geocoder round-trips
 * on every map open would be slow and rate-limited, and Android does no geocoding of its own at all.
 *
 * ## How they were validated, because "first result" would have been wrong
 *
 * Names like `Jollibee`, `McDonald's` or `7-Eleven` have dozens of branches in Bulacan, so a
 * geocoder's first hit scatters pins across the province — and it did: the first pass put *Hapchan*
 * 27 km away and *Shakey's* 30 km away.
 *
 * **The spreadsheet's own Distance column is the control.** Every candidate was scored by how well
 * its straight-line distance from the estate matched the stated one, and the nearest match won.
 *
 * **The stated distances are ROAD distances**, which is why every accepted entry sits slightly
 * *closer* than its label says — a real road never runs straighter than the crow flies. An entry
 * was accepted only between 40 % and 120 % of the stated distance. **That rule was chosen before
 * seeing which entries it would reject**; the tolerance was not widened to make failures pass.
 *
 * ## The last six rows (D4) came from Google Maps, 2026-09-30 — same as web
 *
 * OpenStreetMap could not place six of PMDI's 31 rows, so they stayed absent until Bench asked for
 * them by hand. Each was looked up on Google Maps from the estate and checked against the same rule.
 * **Two of PMDI's figures fit no branch, so those rows carry Google's DRIVING distance instead** and
 * say so beside the entry: S&R Malolos (PMDI 7.9 km; the only S&R in Malolos is 3.5 km by road) and
 * Anytime Fitness (PMDI "36.6 km", read as 3.66; the Sunoria Plaza branch is 3.9 km by road).
 * **Guiguinto Fire Station** is the one entry under the 40 % floor (0.4 km as the crow flies, 2.8 km
 * by road) and is exempted BY NAME in `AmenitiesTest`, with the reason. The full table is in web's
 * `src/lib/amenities.ts`. Tracked as D4 in the Gap Register.
 */
data class Amenity(
    val name: String,
    val category: String,
    /** Kilometres from the estate, **as PMDI stated them** (road distance). Shown to the buyer. */
    val distanceKm: Double,
    val latitude: Double,
    val longitude: Double
)

val AMENITIES: List<Amenity> = listOf(
    Amenity("Puregold", "Mall/Supermarket", 1.6, 14.8412971, 120.8622881),
    Amenity("Robinson's Malolos", "Mall/Supermarket", 4.3, 14.8497215, 120.8232985),
    Amenity("Vista Mall", "Mall/Supermarket", 8.4, 14.8753341, 120.7967813),
    // PMDI's sheet: 7.9 km. 3.5 km is Google's driving distance to the only S&R in Malolos (D4).
    Amenity("S&R Malolos", "Mall/Supermarket", 3.5, 14.8447783, 120.8396993),
    Amenity("Malolos Provincial Hospital", "Hospital", 5.8, 14.8586846, 120.8164953),
    Amenity("Tikay Elementary School", "School/University", 0.8, 14.840947, 120.8541955),
    Amenity("Marcelo H. Del Pilar National High School", "School/University", 2.8, 14.8414965, 120.8387409),
    Amenity("Bulacan State University - Malolos", "School/University", 6.0, 14.8581299, 120.8142423),
    Amenity("Ganchan", "Food and Dining", 0.55, 14.8394688, 120.8571732),
    Amenity("Hapchan", "Food and Dining", 0.6, 14.8398185, 120.8578842),
    Amenity("McDonald's", "Food and Dining", 0.6, 14.8399554, 120.8573659),
    Amenity("Starbucks", "Food and Dining", 0.65, 14.8397463, 120.8582949),
    Amenity("Jollibee", "Food and Dining", 0.8, 14.8417723, 120.8614493),
    Amenity("Shakey's Pizza Parlor", "Food and Dining", 0.6, 14.8394355, 120.85746),
    Amenity("Mercury Drugstore", "Drugstore", 1.6, 14.8281684, 120.8739871),
    Amenity("Uncle John's", "Convenience Store", 0.75, 14.8411423, 120.8615562),
    Amenity("7-Eleven", "Convenience Store", 3.2, 14.8666642, 120.8603673),
    Amenity("DJ Paradise Resort", "Amenities", 3.3, 14.8451001, 120.8380097),
    Amenity("Philippine Arena", "Amenities", 14.2, 14.7934514, 120.9535653),
    Amenity("McArthur Highway", "Road/Highway", 0.6, 14.8389602, 120.8604177),
    Amenity("NLEX Tabang Exit", "Road/Highway", 1.8, 14.8372841, 120.8693182),
    // PMDI's sheet: 36.6 km, read as a typo for 3.66. 3.9 km is Google's driving distance (D4).
    Amenity("Anytime Fitness Gym", "Gym", 3.9, 14.8285155, 120.881424),
    Amenity("HMG Fitness Center", "Gym", 4.8, 14.8514055, 120.8186188),
    Amenity("RCBC", "Bank/ATM", 3.0, 14.8272183, 120.8738071),
    Amenity("Eastwest Bank", "Bank/ATM", 4.5, 14.8503987, 120.8213607),
    Amenity("Holy Family Parish Church", "Church", 2.3, 14.840969, 120.8674756),
    Amenity("Malolos Cathedral", "Church", 6.5, 14.8424529, 120.811576),
    Amenity("Caltex Gas Station", "Gas Station", 0.7, 14.8391251, 120.8586801),
    Amenity("New Manila International Airport (SOON)", "Airport", 12.5, 14.737922, 120.8715506),
    Amenity("Malolos Police Station", "Police Station", 6.5, 14.862293, 120.809566),
    Amenity("Guiguinto Fire Station", "Fire Station", 1.1, 14.8381189, 120.8619512)
)

/**
 * Per-category marker styling.
 *
 * **The glyph is a short label, never an emoji.** Emoji render at wildly different sizes across
 * devices and would make these look like Google's own POI pins, which is the one thing they must
 * NOT look like — the point is that a buyer can tell PMDI's list apart from whatever Google happens
 * to label on the same tile.
 *
 * **Known divergence from web, recorded rather than hidden:** web draws each of these as a coloured
 * pill carrying the glyph. Android currently renders a marker tinted by [hue] with the glyph in the
 * marker title, because a custom pill bitmap is real work and this ships the information first. The
 * [colorHex] and [glyph] are carried here anyway so a future custom-bitmap renderer needs no data
 * change — and so the two platforms cannot drift on *which* colour means which category.
 */
data class AmenityStyle(val glyph: String, val colorHex: String, val hue: Float)

private val AMENITY_CATEGORY_STYLE: Map<String, AmenityStyle> = mapOf(
    "Mall/Supermarket" to AmenityStyle("MALL", "#7C3AED", 270f),
    "Hospital" to AmenityStyle("HOSP", "#DC2626", 0f),
    "School/University" to AmenityStyle("EDU", "#2563EB", 210f),
    "Food and Dining" to AmenityStyle("FOOD", "#EA580C", 25f),
    "Drugstore" to AmenityStyle("RX", "#0891B2", 190f),
    "Convenience Store" to AmenityStyle("24H", "#0D9488", 175f),
    "Amenities" to AmenityStyle("REC", "#DB2777", 330f),
    "Road/Highway" to AmenityStyle("ROAD", "#475569", 210f),
    "Bank/ATM" to AmenityStyle("BANK", "#15803D", 120f),
    "Church" to AmenityStyle("CHRC", "#9333EA", 285f),
    "Gas Station" to AmenityStyle("FUEL", "#B45309", 40f),
    "Airport" to AmenityStyle("AIR", "#0369A1", 200f),
    "Police Station" to AmenityStyle("POL", "#1E3A8A", 225f),
    "Gym" to AmenityStyle("GYM", "#4D7C0F", 86f),
    "Fire Station" to AmenityStyle("FIRE", "#BE123C", 345f)
)

/** Fallback so an unlisted category still renders rather than crashing or vanishing. */
val AMENITY_FALLBACK_STYLE = AmenityStyle("PIN", "#334155", 210f)

fun amenityStyle(category: String): AmenityStyle =
    AMENITY_CATEGORY_STYLE[category] ?: AMENITY_FALLBACK_STYLE

/** Distinct categories present in the data, in the order the entries are declared. */
fun amenityCategories(list: List<Amenity> = AMENITIES): List<String> {
    val seen = LinkedHashSet<String>()
    list.forEach { seen.add(it.category) }
    return seen.toList()
}

/** What the marker says when tapped. Distance is PMDI's stated road distance, and says so. */
fun amenityLabel(amenity: Amenity): String =
    "${amenity.name} — ${formatAmenityDistance(amenity.distanceKm)} away"

/** `0.55` reads as `550 m`, `14.2` as `14.2 km`. Sub-kilometre in metres is how people say it. */
fun formatAmenityDistance(distanceKm: Double): String =
    if (distanceKm < 1.0) "${Math.round(distanceKm * 1000)} m"
    else "${(Math.round(distanceKm * 10) / 10.0)} km"
