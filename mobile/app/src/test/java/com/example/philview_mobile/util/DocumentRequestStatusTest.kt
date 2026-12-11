package com.example.philview_mobile.util

import com.example.philview_mobile.model.DocumentRequest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mirrors web's documentRequests.test.ts (customerDocumentStatusLabel / cancelDocumentRequest). */
class DocumentRequestStatusTest {
    @Test
    fun `Other needs a note and no other type does`() {
        assertEquals("Please add a note saying which document you need.", documentRequestProblem("Other", "   ", emptyList()))
        assertEquals(null, documentRequestProblem("Other", "my title", emptyList()))
        assertEquals(null, documentRequestProblem("Contract to Sell", "", emptyList()))
    }

    @Test
    fun `an identical waiting request is refused and a handled one is not`() {
        val waiting = DocumentRequest(documentType = "Contract to Sell", notes = "Block 1", status = "requested")
        assertEquals(
            "You already have this request waiting for our accountant.",
            documentRequestProblem("Contract to Sell", " Block 1 ", listOf(waiting))
        )
        assertEquals(null, documentRequestProblem("Contract to Sell", "Block 2", listOf(waiting)))
        assertEquals(null, documentRequestProblem("Contract to Sell", "Block 1", listOf(waiting.copy(status = "delivered"))))
    }

    @Test
    fun `only a requested request can be cancelled`() {
        assertTrue(canCancelDocumentRequest("requested"))
        assertTrue(canCancelDocumentRequest("Requested"))
        assertFalse(canCancelDocumentRequest("approved"))
        assertFalse(canCancelDocumentRequest("delivered"))
        assertFalse(canCancelDocumentRequest("cancelled"))
    }

    @Test
    fun `every status has its own label and cancelled never reads as delivered`() {
        assertEquals("Awaiting review", documentRequestStatusLabel("requested"))
        assertEquals("Approved — preparing", documentRequestStatusLabel("approved"))
        assertEquals("Rejected", documentRequestStatusLabel("rejected"))
        assertEquals("Delivered", documentRequestStatusLabel("delivered"))
        assertEquals("Cancelled by you", documentRequestStatusLabel("cancelled"))
        assertEquals("Status unavailable", documentRequestStatusLabel("archived-by-script"))
    }

    @Test
    fun `the accountant notice matches web word for word`() {
        assertEquals(
            "Maria Santos cancelled their request for a copy of: Contract to Sell.",
            documentCancellationMessage("Maria Santos", "Contract to Sell")
        )
        assertEquals(
            "A customer cancelled their request for a copy of: Other.",
            documentCancellationMessage("", "Other")
        )
    }
}
