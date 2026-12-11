package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Past conversations and action announcements (Bench, 2026-10-02). The same literals are pinned in
 * the web repo's `src/__tests__/chatConversations.test.ts`.
 */
class ChatConversationsTest {
    private fun bot(text: String) = StoredChatMessage(id = "b", text = text, isBot = true, timestamp = "2026-10-02T00:00:00Z")
    private fun me(text: String) = StoredChatMessage(id = "u", text = text, isBot = false, timestamp = "2026-10-02T00:00:00Z")

    @Test
    fun keepsTheActiveConversationAtCurrentSoOlderVersionsKeepWorking() {
        assertEquals("current", CURRENT_CHAT_SESSION_ID)
        assertEquals(60, CHAT_TITLE_MAX_LENGTH)
        assertEquals(50, PAST_CONVERSATIONS_MAX)
    }

    @Test
    fun aGreetingAloneIsNotWorthKeeping() {
        assertFalse(hasCustomerMessages(listOf(bot("Hello!"))))
        assertFalse(hasCustomerMessages(listOf(bot("Hello!"), me("   "))))
        assertTrue(hasCustomerMessages(listOf(bot("Hello!"), me("Hi"))))
    }

    @Test
    fun namesAConversationAfterTheFirstCustomerMessage() {
        assertEquals("Show me houses", conversationTitle(listOf(bot("Hello!"), me("  Show me\n  houses  "), me("later"))))
        val long = conversationTitle(listOf(me("x".repeat(80))))
        assertEquals(CHAT_TITLE_MAX_LENGTH, long.length)
        assertTrue(long.endsWith("…"))
        assertEquals("Conversation", conversationTitle(listOf(bot("Hello!"))))
    }

    @Test
    fun announcesWhereEachActionTakesTheCustomer() {
        assertEquals("Taking you to your Balance.", announceAction(ChatAction(type = "navigate", target = "balance")))
        assertEquals("Signing you out.", announceAction(ChatAction(type = "logout")))
        assertEquals(
            "Opening Villa Hasen's details page.",
            announceAction(ChatAction(type = "client", name = "show_property", payload = mapOf("query" to "Villa Hasen")))
        )
        assertEquals(
            "Taking you to Appointments to open the booking form.",
            announceAction(ChatAction(type = "client", name = "toggle_appointment_form", payload = emptyMap()))
        )
        assertEquals(
            "Taking you to Properties to show properties in Malolos.",
            announceAction(ChatAction(type = "client", name = "filter_properties", payload = mapOf("location" to "Malolos")))
        )
    }

    // Bench, 2026-10-02 (critical): he could not tell whether an appointment request had gone out.
    @Test
    fun saysWhetherABookingIsSentOrOnlyFilledIn() {
        assertEquals(
            "Taking you to Appointments to fill in the booking form. Nothing is sent until you press Submit.",
            announceAction(ChatAction(type = "client", name = "schedule_appointment", payload = emptyMap()))
        )
        assertEquals(
            "Taking you to Appointments to send your appointment request.",
            announceAction(ChatAction(type = "client", name = "submit_appointment", payload = emptyMap()))
        )
    }

    @Test
    fun reportsASavedRequestAsARequestThatIsStillPending() {
        val note = appointmentRequestSentNote("Residential Consultation", "Villa Hasen", "2026-10-20", "14:00")
        assertEquals(
            "Your appointment request has been sent: Residential Consultation for Villa Hasen on October 20, 2026 at 2:00 PM. " +
                "It is pending until our team confirms it. You can see it under Pending appointments.",
            note
        )
        assertFalse(Regex("\\b(booked|confirmed|scheduled)\\b", RegexOption.IGNORE_CASE).containsMatchIn(note))
        assertFalse(isActionAnnouncement(note))
        assertTrue(
            appointmentRequestSentNote("Residential Consultation", "Consultation", "2026-01-05", "09:30")
                .contains("Residential Consultation on January 5, 2026 at 9:30 AM.")
        )
    }

    @Test
    fun formatsDatesAndTimes() {
        assertEquals("March 1, 2026", chatDateLabel("2026-03-01"))
        assertEquals("tomorrow", chatDateLabel("tomorrow"))
        assertEquals("12:05 AM", chatTimeLabel("00:05"))
        assertEquals("12:00 PM", chatTimeLabel("12:00"))
        assertEquals("11:59 PM", chatTimeLabel("23:59"))
    }

    @Test
    fun aResultToldToTheChatIsShownExactlyOnce() {
        PhilipChatNotes.take()
        PhilipChatNotes.tell("  sent  ")
        PhilipChatNotes.tell(" ")
        assertEquals(listOf("sent"), PhilipChatNotes.take())
        assertEquals(emptyList<String>(), PhilipChatNotes.take())
    }

    @Test
    fun saysNothingForAScreenThePhoneDoesNotHave() {
        // "documents" opens My Documents since 2026-10-05 (Q84); a staff page still opens nothing.
        assertNull(announceAction(ChatAction(type = "navigate", target = "clients")))
    }

    @Test
    fun announcesTheCustomersOwnScreens() {
        assertEquals("Taking you to My Documents.", announceAction(ChatAction(type = "navigate", target = "documents")))
        assertEquals("Taking you to My Properties.", announceAction(ChatAction(type = "navigate", target = "myProperties")))
    }

    @Test
    fun everyClientActionIsAnnouncedAndRecognised() {
        for (name in ChatContract.ACTION_NAMES) {
            val line = announceAction(ChatAction(type = "client", name = name, payload = emptyMap()))
            assertTrue(name, line != null && isActionAnnouncement(line))
        }
    }

    @Test
    fun anOrdinaryReplyIsNotAnAnnouncement() {
        assertFalse(isActionAnnouncement("Opening hours are 8 to 5."))
        assertFalse(isActionAnnouncement("Here are the details for Villa Hasen."))
    }
}
