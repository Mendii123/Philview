package com.example.philview_mobile.util

import androidx.compose.ui.graphics.Color
import com.example.philview_mobile.ui.theme.Amber50
import com.example.philview_mobile.ui.theme.Blue40
import com.example.philview_mobile.ui.theme.Gold60
import com.example.philview_mobile.ui.theme.Green40
import com.example.philview_mobile.ui.theme.Neutral60
import com.example.philview_mobile.ui.theme.Red40

/**
 * Badge fill colours, one place for every domain.
 *
 * These are plain functions rather than `@Composable` on purpose: several call
 * sites read them into a local `val` outside a composable scope, and making
 * them theme-aware would be a wider change than this pass warrants. They
 * therefore pick mid-tones that hold up as a fill against **both** the light
 * and dark surfaces. `StatusBadge` derives a readable foreground from whatever
 * comes back, so contrast is handled there rather than guessed here.
 *
 * Three deliberate changes from the previous mapping:
 * - **Neutral is `Neutral60`, not `PhilviewGray`.** The old `#D9D9D9` fill with
 *   white label text was about 1.1:1 — a "Sold" or "Closed" badge was legible
 *   only as a smudge.
 * - **Pending/warning is `Gold60`, not the brand `PhilviewYellow`.** Brand gold
 *   is a fill colour, never a text background; at `#F4C542` a white label sits
 *   near 1.7:1.
 * - **A genuinely negative outcome is `Red40`, not orange.** Cancelled and
 *   Rejected used the same colour as an accent, because `error` and `tertiary`
 *   were literally the same value. Expired stays amber — a quotation lapsing is
 *   not a failure, and colour is the only thing distinguishing the two.
 */

private val StatusSuccess = Green40
private val StatusPending = Gold60
private val StatusInfo = Blue40
private val StatusNeutral = Neutral60
private val StatusNegative = Red40
private val StatusWarning = Amber50

/**
 * Property status, and the ONLY palette here that is pinned to web's exact values.
 *
 * Two changes, 2026-09-15, and both follow from `StatusBadge` becoming a swatch:
 *
 * **1. Sold is RED, not grey (Q62).** Q54 decided this on web with its reasoning written down --
 * *"a buyer reading one legend should not have to learn a second"* -- and the decision never
 * crossed the repo boundary. Grey-for-sold was defensible on its own terms and is still not what
 * the other three surfaces do.
 *
 * **2. The hues are the LOT hues, which are web's hues.** `SitePlanView.kt` already draws parcels
 * in `#16A34A` / `#EAB308` / `#DC2626` -- so this app was rendering two different greens for one
 * idea, a bright one on the site plan and a dark `Green40` on a property badge. The dark tones
 * existed for a specific reason: the badge was a FILLED surface with a white label on it, and
 * `Green40` at `#1B7C33` is what made that legible. **The swatch removes that constraint** --
 * the mark carries no text now, the label sits on the surface in `onSurface` -- so the reason for
 * the darker tones lapsed and the two greens can converge on the one both platforms already share.
 *
 * The other vocabularies below are deliberately NOT changed in this pass: the same contrast
 * constraint has lapsed for them too, but they have no web counterpart to converge ON, so picking
 * new values for them would be inventing a palette rather than reconciling one.
 */
private val PropertyAvailable = Color(0xFF16A34A)
private val PropertyReserved = Color(0xFFEAB308)
private val PropertySold = Color(0xFFDC2626)

fun propertyStatusColor(status: String): Color =
    when (status.lowercase()) {
        "available" -> PropertyAvailable
        "reserved" -> PropertyReserved
        "sold" -> PropertySold
        else -> PropertyAvailable
    }

/**
 * Payment-schedule status on a customer's own property (My Properties).
 *
 * **Converges with web's `PAYMENT_SCHEDULE_HUES` rather than inventing values:** overdue reuses
 * Sold's red and paid reuses Available's green, because those readings genuinely are the same
 * ("stop" / "fine"), and `active` takes the brand blue already in the palette. The two property
 * hues below are already numerically identical to web's, so this map is too.
 *
 * It stays SEPARATE from `propertyStatusColor` on purpose -- a parcel's availability and a
 * customer's payment progress are different domain objects, the same split web keeps.
 */
private val ScheduleActive = Color(0xFF2E5D9F)

fun ownedPropertyStatusColor(status: String): Color =
    when (status.lowercase()) {
        "overdue" -> PropertySold
        "paid" -> PropertyAvailable
        else -> ScheduleActive
    }

/**
 * QA #22 purchase steps, converging with web's `progress` domain: done = Available's green, in
 * progress = the schedule's brand blue; not started and not needed stay neutral.
 */
fun purchaseStepStatusColor(status: String): Color =
    when (status.lowercase()) {
        "done" -> PropertyAvailable
        "in-progress" -> ScheduleActive
        else -> StatusNeutral
    }

fun appointmentStatusColor(status: String): Color =
    when (status.lowercase()) {
        "confirmed" -> StatusSuccess
        "pending" -> StatusPending
        "completed" -> StatusInfo
        "cancelled", "canceled" -> StatusNegative
        else -> StatusNeutral
    }

fun inquiryStatusColor(status: String): Color =
    when (status.lowercase()) {
        "new" -> StatusPending
        "open" -> StatusPending
        "in progress" -> StatusInfo
        "in-progress" -> StatusInfo
        "resolved" -> StatusSuccess
        "closed" -> StatusNeutral
        else -> StatusNeutral
    }

fun quotationStatusColor(status: String): Color =
    when (status.lowercase()) {
        "accepted" -> StatusSuccess
        "declined", "rejected" -> StatusNegative
        "expired" -> StatusWarning
        else -> StatusNeutral
    }

fun documentRequestStatusColor(status: String): Color =
    when (status.lowercase()) {
        "requested" -> StatusPending
        "approved" -> StatusInfo
        "delivered" -> StatusSuccess
        "rejected" -> StatusNegative
        else -> StatusNeutral
    }

fun interiorRequestStatusColor(status: String): Color =
    when (status.lowercase()) {
        "pending" -> StatusPending
        "approved" -> StatusSuccess
        "rejected" -> StatusNegative
        else -> StatusNeutral
    }

fun notificationTypeColor(type: String): Color =
    when (type.lowercase()) {
        "appointment" -> StatusSuccess
        "payment" -> StatusPending
        "inquiry" -> StatusInfo
        "document_request" -> StatusInfo
        "interior_request" -> StatusWarning
        "general" -> StatusNeutral
        else -> StatusNeutral
    }
