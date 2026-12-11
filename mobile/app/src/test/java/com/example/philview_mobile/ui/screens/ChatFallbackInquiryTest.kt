package com.example.philview_mobile.ui.screens

import org.junit.Assert.assertFalse
import org.junit.Assert.assertEquals
import org.junit.Test
import com.example.philview_mobile.util.ChatAction

class ChatFallbackInquiryTest {
    // Exercise the real screen fallback so a correct utility wired to the wrong caller cannot pass.
    private fun actionFor(message: String): ChatAction? {
        val method = Class.forName("com.example.philview_mobile.ui.screens.ChatbotScreenKt")
            .getDeclaredMethod("fallbackCommand", String::class.java).apply { isAccessible = true }
        val result = method.invoke(null, message)
        return result.javaClass.getDeclaredField("action").apply { isAccessible = true }.get(result) as? ChatAction
    }

    @Test
    fun unansweredQuestionMentioningAppointmentDoesNotOpenBooking() {
        for (question in listOf("What documents are required for an appointment?", "What is the cancellation fee for an appointment?",
            "What is your Facebook page?", "What are the site visit requirements?", "Don't book an appointment, I only have a question")) {
            val action = actionFor(question)
            assertFalse("A question must not create/change an appointment: $question", action?.name in listOf("schedule_appointment", "cancel_appointment"))
        }
    }

    @Test
    fun explicitlyRequestedBookingsStillOpen() {
        for (request in listOf("Book an appointment tomorrow at 2pm", "Can we schedule a consultation?", "I want to visit the property", "Magpa-schedule ako ng appointment", "I'd like an appointment", "We’d like a consultation")) {
            assertEquals(request, "schedule_appointment", actionFor(request)?.name)
        }
    }

    @Test
    fun explicitCancellationStillAsksForConfirmation() {
        val action = actionFor("Please cancel my appointment")
        assertEquals("cancel_appointment", action?.name)
        assertEquals(true, action?.requiresConfirmation)
    }
}
