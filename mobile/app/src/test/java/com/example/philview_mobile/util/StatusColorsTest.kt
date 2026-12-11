package com.example.philview_mobile.util

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

/**
 * Pins the property status palette against **web**, which is the one thing nothing else can check.
 *
 * `statusColors.test.ts` on the web side resolves every path from its own repo root, so it cannot
 * see Kotlin; this file cannot see TypeScript. There is no build-time link between the two, so
 * these literals ARE the link — the same arrangement `PasswordPolicy.kt` and `passwordPolicy.ts`
 * have, and `GlbValidation.kt` and `glbValidation.ts` after it.
 *
 * Two things are being held still here, both decided elsewhere and both previously un-enforced:
 *
 * 1. **Sold is RED (Q62).** Q54 decided this on web with its reasoning written down — *"a buyer
 *    reading one legend should not have to learn a second"* — and the decision sat un-crossed at
 *    the repo boundary for a day while `propertyStatusColor` still returned grey.
 * 2. **The hues are the SITE PLAN's hues, which are web's hues.** `SitePlanView.kt` has always
 *    drawn parcels in these exact values, so before this the app rendered two different greens for
 *    one idea. The darker `Green40` existed only because the badge was a filled surface needing a
 *    legible white label on top; the swatch removed that constraint.
 */
class StatusColorsTest {

    // The three values web's `STATUS_HUES` holds, and `SitePlanView.kt`'s lot fills already used.
    private val webAvailable = Color(0xFF16A34A)
    private val webReserved = Color(0xFFEAB308)
    private val webSold = Color(0xFFDC2626)

    @Test
    fun `property status matches web's palette exactly`() {
        assertEquals(webAvailable, propertyStatusColor("Available"))
        assertEquals(webReserved, propertyStatusColor("Reserved"))
        assertEquals(webSold, propertyStatusColor("Sold"))
    }

    @Test
    fun `status lookup is case-insensitive, because Firestore holds both casings`() {
        assertEquals(propertyStatusColor("Available"), propertyStatusColor("available"))
        assertEquals(propertyStatusColor("SOLD"), propertyStatusColor("sold"))
    }

    @Test
    fun `sold is red, not grey - Q62`() {
        // The specific regression this file exists for. Neutral60 is what it used to return.
        assertEquals(webSold, propertyStatusColor("Sold"))
        assertNotEquals(Color(0xFF75808F), propertyStatusColor("Sold"))
    }

    @Test
    fun `an unrecognised status reads as Available, matching web`() {
        // Web's `propertyStatusHue` falls back the same way, on the stated grounds that a design in
        // PMDI's catalogue should not vanish from a listing over an unexpected string. Note the LOT
        // map deliberately fails the other way — refusing to offer a parcel is the safe failure
        // there, offering a sold one is not.
        assertEquals(webAvailable, propertyStatusColor("Pending"))
        assertEquals(webAvailable, propertyStatusColor(""))
    }

    @Test
    fun `the other vocabularies are NOT pinned to web and keep their own values`() {
        // Deliberate: the filled-badge contrast constraint lapsed for these too, but they have no
        // web counterpart to converge on, so changing them would be inventing a palette rather
        // than reconciling one. This asserts they were left alone rather than swept along.
        assertNotEquals(propertyStatusColor("Available"), appointmentStatusColor("Confirmed"))
    }
}
