package com.example.philview_mobile.util

/**
 * QA #1: the first-open tutorial -- a short swipe-through shown once per device after a CUSTOMER
 * signs in, replayable from Profile & Settings > Support (Bench, 2026-10-01: Android, customers only,
 * a per-device flag, no Firestore change).
 *
 * ## The copy is scoped to §14, and it mirrors web on purpose
 *
 * Every claim below is the Android-side reading of web's `src/lib/platformFeatures.ts`, which is
 * written to the thesis scope's §14 out-of-scope list -- a tutorial that overstates the product is
 * the easiest thing for a panel to disprove by tapping. So, as there:
 * - Balance and My Properties are VIEW only; Philview processes no payments of any kind.
 * - AR is interior furnishing only -- no structural or exterior changes.
 * - Philip hands decisions to PMDI staff and never approves anything.
 * - The site plan is for looking and enquiring; no parcel is held, reserved or paid for in the app.
 * There is no build-time link to the web file; `CustomerTutorialTest` pins the scope claims here.
 */

/** The role the tutorial is for. Staff use the web dashboards; the tour describes the customer app. */
const val CUSTOMER_TUTORIAL_ROLE = "client"

/**
 * True for a customer account. A missing role reads as `client`, as on web and in
 * [EmailVerification]: a brand-new account's `users/{uid}` document may not exist yet when its
 * role is first read, and that is exactly the person the tutorial is for.
 */
fun isCustomerRole(role: String?): Boolean =
    (role?.trim()?.lowercase()?.takeIf { it.isNotEmpty() } ?: CUSTOMER_TUTORIAL_ROLE) == CUSTOMER_TUTORIAL_ROLE

/** Show the tutorial automatically only to a customer who has not seen it on this device. */
fun shouldShowTutorial(role: String?, seen: Boolean): Boolean = !seen && isCustomerRole(role)

/**
 * One card of the swipe-through. [id] is stable so the screen can pick an icon for it without the
 * copy carrying UI types; [scopeNote] is the honest limit, rendered as its own line rather than
 * buried in [body] -- the `scopeNote` arrangement web's feature cards use.
 */
data class TutorialCard(
    val id: String,
    val title: String,
    val body: String,
    val scopeNote: String? = null
)

object TutorialCardIds {
    const val BROWSE = "browse"
    const val BOOK = "book"
    const val BALANCE = "balance"
    const val AR = "ar"
    const val PHILIP = "philip"
}

val CUSTOMER_TUTORIAL_CARDS: List<TutorialCard> = listOf(
    TutorialCard(
        id = TutorialCardIds.BROWSE,
        title = "Browse properties and the site plan",
        body = "Look through PMDI's house designs, then open the Malolos Heights Estate plan on the " +
            "Properties map and tap a parcel for its block, lot, area and rate. Availability comes " +
            "from live records, not from the drawing.",
        scopeNote = "Looking and enquiring only. No parcel can be held, reserved or paid for in the " +
            "app — PMDI staff handle every reservation."
    ),
    TutorialCard(
        id = TutorialCardIds.BOOK,
        title = "Book a viewing",
        body = "Request a viewing or a consultation, choose a time, and the request goes to the right " +
            "department. Follow it from pending to confirmed in Appointments; you are notified when " +
            "it changes."
    ),
    TutorialCard(
        id = TutorialCardIds.BALANCE,
        title = "Your balance, itemised",
        body = "Balance and My Properties show the contract price, what you have paid, what is left " +
            "and when the next payment falls due — per property, not one lump figure.",
        scopeNote = "Viewing only. Philview processes no payments of any kind — settlement stays " +
            "with PMDI directly."
    ),
    TutorialCard(
        id = TutorialCardIds.AR,
        title = "See the furniture before you buy",
        body = "Arrange real furniture models inside a unit, then view the room in augmented reality " +
            "through your phone's camera, at true scale. Save the layout and ask PMDI to review it.",
        scopeNote = "Interior furnishing only — Philview does not model structural or exterior changes."
    ),
    TutorialCard(
        id = TutorialCardIds.PHILIP,
        title = "Ask Philip",
        body = "Ask about listings, your appointments or your balance in plain language. Philip can " +
            "open the right screen or start a booking, and anything that changes a real record asks " +
            "you to confirm first.",
        scopeNote = "Philip never approves anything and never quotes a price or policy it cannot " +
            "source. Decisions stay with PMDI staff."
    )
)
