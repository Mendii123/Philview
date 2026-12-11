package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mirrors web `replyThreads.test.ts` (team QA 2026-10-25). */
class ReplyThreadsTest {
    @Test
    fun `an inquiry starts on staff, then alternates`() {
        assertEquals("staff", whoseTurn(ThreadKind.INQUIRIES, null))
        assertFalse(customerCanReply(ThreadKind.INQUIRIES, null))
        assertTrue(customerCanReply(ThreadKind.INQUIRIES, "client"))
        assertFalse(customerCanReply(ThreadKind.INQUIRIES, "staff"))
    }

    @Test
    fun `either side may start an appointment thread`() {
        assertEquals("either", whoseTurn(ThreadKind.APPOINTMENTS, null))
        assertTrue(customerCanReply(ThreadKind.APPOINTMENTS, null))
        assertFalse(customerCanReply(ThreadKind.APPOINTMENTS, "staff"))
    }

    @Test
    fun `follow-up is once a day while an open inquiry waits on staff`() {
        val now = 1_000_000_000_000L
        assertTrue(canFollowUp(ThreadState(status = "New"), now))
        assertFalse(canFollowUp(ThreadState(status = "New", followUpAt = now - 60_000), now))
        assertTrue(canFollowUp(ThreadState(status = "New", followUpAt = now - FOLLOW_UP_INTERVAL_MS - 1), now))
        assertFalse(canFollowUp(ThreadState(status = "Resolved"), now))
        assertFalse(canFollowUp(ThreadState(status = "In Progress", nextReplyBy = "client"), now))
    }
}
