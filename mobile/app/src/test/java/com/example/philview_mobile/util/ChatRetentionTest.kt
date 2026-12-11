package com.example.philview_mobile.util

import com.example.philview_mobile.model.ChatMessage
import com.example.philview_mobile.model.ChatSender
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** QA #21. The same literals are pinned in the web repo's `src/__tests__/chatRetention.test.ts`. */
class ChatRetentionTest {
    private val day = 24L * 60L * 60L * 1000L
    private val now = Instant.parse("2026-10-01T00:00:00.000Z").toEpochMilli()
    private fun at(msAgo: Long, id: String = msAgo.toString()) =
        StoredChatMessage(id = id, text = id, isBot = false, timestamp = Instant.ofEpochMilli(now - msAgo).toString())

    @Test
    fun keepsNinetyDaysAndAtMostOneHundredMessages() {
        assertEquals(90, CHAT_RETENTION_DAYS)
        assertEquals(90L * day, CHAT_RETENTION_MS)
        assertEquals(100, CHAT_STORED_MESSAGES_MAX)
        assertEquals(now + 90L * day, chatExpiryMs(now))
    }

    @Test
    fun dropsMessagesOlderThanNinetyDaysAndKeepsOrder() {
        val kept = pruneChatMessages(listOf(at(91 * day, "old"), at(89 * day, "a"), at(day, "b"), at(0, "c")), now)
        assertEquals(listOf("a", "b", "c"), kept.map { it.id })
    }

    @Test
    fun theNinetyDayEdgeIsInclusive() {
        assertEquals(1, pruneChatMessages(listOf(at(90 * day, "edge")), now).size)
        assertEquals(0, pruneChatMessages(listOf(at(90 * day + 1, "past")), now).size)
    }

    @Test
    fun keepsOnlyTheNewestHundred() {
        val many = (0 until 150).map { at((150 - it) * 1000L, "m$it") }
        val kept = pruneChatMessages(many, now)
        assertEquals(100, kept.size)
        assertEquals("m50", kept.first().id)
        assertEquals("m149", kept.last().id)
    }

    @Test
    fun anUnreadableTimestampIsTreatedAsOld() {
        assertTrue(pruneChatMessages(listOf(StoredChatMessage("x", "x", true, "not a date")), now).isEmpty())
    }

    @Test
    fun readsOnlyTheSharedDocumentShape() {
        val raw = listOf(
            mapOf("id" to "1", "text" to "hi", "isBot" to true, "timestamp" to "2026-10-01T00:00:00.000Z"),
            mapOf("id" to 1L, "text" to "bad id", "isBot" to true, "timestamp" to "x"),
            mapOf("id" to "3", "text" to "web sender field", "sender" to "Bot", "timestamp" to "x"),
            "not a map"
        )
        assertEquals(listOf("1"), parseStoredChatMessages(raw).map { it.id })
        assertTrue(parseStoredChatMessages(null).isEmpty())
    }

    @Test
    fun roundTripsWithWebsIsoTimestampsAndRenumbersIds() {
        // Web writes Date.toISOString(); a history written by both platforms may repeat ids.
        val stored = listOf(
            StoredChatMessage("7", "from web", true, "2026-09-30T10:00:00.000Z"),
            StoredChatMessage("7", "from phone", false, "2026-09-30T10:01:00Z")
        )
        val restored = restoreChatMessages(stored)
        assertEquals(listOf(1, 2), restored.map { it.id })
        assertEquals(ChatSender.Bot, restored[0].sender)
        assertEquals(Instant.parse("2026-09-30T10:01:00Z").toEpochMilli(), restored[1].timestamp)
        val back = toStoredChatMessage(ChatMessage(id = 9, sender = ChatSender.User, text = "hey", timestamp = restored[1].timestamp))
        assertEquals("9", back.id)
        assertFalse(back.isBot)
        assertEquals(restored[1].timestamp, parseIsoMillis(back.timestamp))
    }

    @Test
    fun theDocumentBodyIsWebsShapeAndPruned() {
        val fields = chatHistoryFields(listOf(at(91 * day, "old"), at(0, "new")), now)
        @Suppress("UNCHECKED_CAST")
        val messages = fields["messages"] as List<Map<String, Any>>
        assertEquals(1, messages.size)
        assertEquals(setOf("id", "text", "isBot", "timestamp"), messages[0].keys)
    }
}
