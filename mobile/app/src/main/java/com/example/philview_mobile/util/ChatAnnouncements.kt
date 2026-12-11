package com.example.philview_mobile.util

/**
 * Bench, 2026-10-02: "I want it to communicate to me clearly about what it's about to do." Every
 * action Philip runs is announced in the chat in plain words, naming the screen it opens. The line
 * is built from the action itself, never from the model's reply, which can be vague or even ask
 * "Shall I open…?" for an action that is already running. It does not ask: confirmation stays where
 * it was.
 *
 * Mirrors web's `src/lib/chatAnnouncements.ts`. The screens differ (the app has Home, FAQs and a
 * menu where the website has a Dashboard and Company Details), so the WORDING follows each
 * platform's own screens, but the two sentence shapes are shared -- "Taking you to …" and
 * "Opening …'s details page." -- because both platforms save to the same conversation and both
 * leave these lines out of the history sent to the model ([isActionAnnouncement]).
 */
internal fun announceAction(action: ChatAction): String? {
    if (action.type == "logout") return "Signing you out."
    if (action.type == "navigate") {
        // null: the phone has no such screen, so nothing opens and the screen says so instead.
        val screen = when (ChatContract.destination(action.target) ?: return null) {
            ChatContract.Destination.DASHBOARD -> "Home"
            ChatContract.Destination.PROPERTIES -> "Properties"
            ChatContract.Destination.APPOINTMENTS -> "Appointments"
            ChatContract.Destination.BALANCE -> "your Balance"
            ChatContract.Destination.FAQ -> "FAQs"
            ChatContract.Destination.MENU -> "the menu"
            ChatContract.Destination.NOTIFICATIONS -> "Notifications"
            ChatContract.Destination.IMAGE_SEARCH -> "Image Search"
            ChatContract.Destination.CHAT_HISTORY -> "Past conversations"
            ChatContract.Destination.AR_VIEWER -> "the AR viewer"
            ChatContract.Destination.INQUIRIES -> "My Inquiries"
            ChatContract.Destination.DOCUMENTS -> "My Documents"
            ChatContract.Destination.INTERIORS -> "My Interior Requests"
            ChatContract.Destination.MY_PROPERTIES -> "My Properties"
            ChatContract.Destination.WISHLIST -> "your Saved Properties"
            ChatContract.Destination.ACTIVITY -> "Activity"
            ChatContract.Destination.TERMS -> "the Terms and Conditions"
            ChatContract.Destination.PRIVACY -> "the Privacy Policy"
        }
        return "Taking you to $screen."
    }

    val payload = action.payload
    fun text(vararg keys: String): String? =
        keys.firstNotNullOfOrNull { key -> (payload?.get(key) as? String)?.trim()?.takeIf { it.isNotEmpty() } }
    val name = text("propertyName", "query", "name")

    return when (action.name) {
        "show_property" -> "Opening ${name ?: "the property"}'s details page."
        "filter_properties" ->
            text("location")?.let { "Taking you to Properties to show properties in $it." }
                ?: "Taking you to Properties to show the matching properties."
        "clear_property_filters" -> "Taking you to Properties to clear your filters."
        "set_view_mode" ->
            if (text("mode", "view") == "map") "Taking you to Properties to switch to the map view."
            else "Taking you to Properties to switch the view."
        "close_property" -> "Taking you to Properties to close the property details."
        // The app never sends a booking from this action -- it fills the form -- so it says so in as
        // many words (Bench, 2026-10-02: he could not tell whether a request had gone out).
        "schedule_appointment" -> "Taking you to Appointments to fill in the booking form. $APPOINTMENT_NOT_SENT_HINT"
        "toggle_appointment_form" -> "Taking you to Appointments to open the booking form."
        "submit_appointment" -> "Taking you to Appointments to send your appointment request."
        "reset_appointment_form" -> "Taking you to Appointments to clear the booking form."
        "cancel_appointment" -> "Taking you to Appointments to cancel your appointment."
        "dismiss_appointment" -> "Taking you to Appointments to remove that appointment from your list."
        "reschedule_appointment" -> "Taking you to Appointments to reschedule your appointment."
        "show_responses" -> "Taking you to Appointments to show your appointment updates."
        "view_confirmed_property", "open_ar_view" -> "Taking you to the AR viewer for ${name ?: "the property"}."
        "show_balance" -> "Taking you to your Balance."
        "show_company_details" -> "Taking you to FAQs to show our company details."
        "escalate_inquiry" -> "Taking you to Home after sending your question to our team."
        else -> "Taking you to the right screen for that."
    }
}

/** Whether a saved bot message is one of the lines above (the same test as web's). */
fun isActionAnnouncement(text: String): Boolean {
    val t = text.trim()
    return t.startsWith("Taking you to ") || t == "Signing you out." ||
        (t.startsWith("Opening ") && t.endsWith("'s details page."))
}

/** Said whenever Philip fills the booking form without sending it. "Submit" is the form's own button. */
const val APPOINTMENT_NOT_SENT_HINT = "Nothing is sent until you press Submit."

private val CHAT_MONTHS = listOf(
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
)

/** `2026-10-20` -> `October 20, 2026`; anything else is returned as it is. */
fun chatDateLabel(date: String): String {
    val match = Regex("""^(\d{4})-(\d{2})-(\d{2})$""").find(date.trim()) ?: return date
    val month = CHAT_MONTHS.getOrNull(match.groupValues[2].toInt() - 1) ?: return date
    return "$month ${match.groupValues[3].toInt()}, ${match.groupValues[1]}"
}

/** `14:00` -> `2:00 PM`. */
fun chatTimeLabel(time: String): String {
    val match = Regex("""^(\d{1,2}):(\d{2})$""").find(time.trim()) ?: return time
    val hour = match.groupValues[1].toInt()
    if (hour > 23) return time
    return "${if (hour % 12 == 0) 12 else hour % 12}:${match.groupValues[2]} ${if (hour >= 12) "PM" else "AM"}"
}

/**
 * What Philip says once a request it sent has actually been SAVED (Bench, 2026-10-02: "it didn't
 * tell me or notify me it already requested the appointment"). Same sentence as web's
 * `appointmentRequestSentNote()`. It says "request" and "pending": nothing is booked until staff
 * confirm. Unlike the "Taking you to…" lines it stays in the history sent to the model.
 */
fun appointmentRequestSentNote(type: String, propertyName: String?, date: String, time: String): String {
    val property = propertyName?.trim().orEmpty()
    val forProperty = if (property.isNotEmpty() && property != "Consultation") " for $property" else ""
    return "Your appointment request has been sent: $type$forProperty on ${chatDateLabel(date)} at ${chatTimeLabel(time)}. " +
        "It is pending until our team confirms it. You can see it under Pending appointments."
}

const val APPOINTMENT_REQUEST_FAILED_NOTE =
    "I could not send your appointment request, so nothing was requested. Please try again, or press Submit on the form."

/**
 * How a SCREEN reports back into Philip's conversation -- the result of something Philip started.
 * The chat is its own screen and is gone by the time the result exists, so results are queued here
 * and the chat shows them the next time it opens (web: `tellPhilipChat` / `takePhilipNotes`).
 * In memory only: it lasts the app process, which is as long as the result is news.
 */
object PhilipChatNotes {
    private val pending = mutableListOf<String>()

    @Synchronized
    fun tell(text: String) {
        if (text.isNotBlank()) pending.add(text.trim())
    }

    @Synchronized
    fun take(): List<String> = pending.toList().also { pending.clear() }
}
