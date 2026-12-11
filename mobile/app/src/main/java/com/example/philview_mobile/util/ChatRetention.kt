package com.example.philview_mobile.util

import com.example.philview_mobile.model.ChatMessage
import com.example.philview_mobile.model.ChatSender
import java.time.Instant

/**
 * Philip's saved conversations (QA #21, Bench 2026-10-01; past conversations 2026-10-02), shared
 * with the website, each kept for 90 days.
 *
 * Both platforms read and write the active one at `users/{uid}/chat_sessions/current`; past ones
 * sit beside it under their own ids, with the same shape plus a `title`:
 *
 *   { messages: [{ id: String, text: String, isBot: Boolean, timestamp: ISO-8601 String }],
 *     updatedAt: server timestamp, expiresAt: Timestamp }
 *
 * Mirrored from the web repo's `src/lib/chatRetention.ts` with no build-time link: the same
 * literals are pinned in `ChatRetentionTest` and in web's `chatRetention.test.ts`, so change both
 * in one pass. A Firestore TTL policy on `expiresAt` (declared in the web repo) deletes a
 * conversation nobody touched for 90 days; pruning on every save covers active ones.
 */
const val CHAT_RETENTION_DAYS = 90
const val CHAT_RETENTION_MS = CHAT_RETENTION_DAYS * 24L * 60L * 60L * 1000L
const val CHAT_STORED_MESSAGES_MAX = 100

/**
 * Past conversations (Bench, 2026-10-02). The ACTIVE conversation stays at `chat_sessions/current`;
 * "New conversation" moves it to `chat_sessions/{autoId}` with a `title`, opening a past one swaps it
 * back into `current` and deletes its old copy, and a past one can be deleted on its own. Same
 * literals as web's `chatRetention.ts`, pinned in `ChatRetentionTest` and `chatConversations.test.ts`.
 */
const val CURRENT_CHAT_SESSION_ID = "current"
const val CHAT_TITLE_MAX_LENGTH = 60
const val PAST_CONVERSATIONS_MAX = 50

data class PastConversation(val id: String, val title: String, val updatedAtMs: Long)

/** A greeting alone is not worth keeping; one customer message is. */
fun hasCustomerMessages(messages: List<StoredChatMessage>): Boolean =
    messages.any { !it.isBot && it.text.isNotBlank() }

/** A past conversation's name in the list: its first customer message, on one line, cut to 60. */
fun conversationTitle(messages: List<StoredChatMessage>): String {
    val first = messages.firstOrNull { !it.isBot && it.text.isNotBlank() } ?: return "Conversation"
    val oneLine = first.text.replace(Regex("\\s+"), " ").trim()
    return if (oneLine.length > CHAT_TITLE_MAX_LENGTH) {
        oneLine.take(CHAT_TITLE_MAX_LENGTH - 1).trimEnd() + "…"
    } else {
        oneLine
    }
}

data class StoredChatMessage(
    val id: String,
    val text: String,
    val isBot: Boolean,
    val timestamp: String
)

fun parseIsoMillis(value: String): Long? = runCatching { Instant.parse(value).toEpochMilli() }.getOrNull()

/** Messages from the last 90 days, newest [CHAT_STORED_MESSAGES_MAX], in their original order. */
fun pruneChatMessages(messages: List<StoredChatMessage>, nowMs: Long): List<StoredChatMessage> {
    val cutoff = nowMs - CHAT_RETENTION_MS
    // An unreadable timestamp is treated as old: a message that cannot be dated cannot be kept "for 90 days".
    return messages.filter { message -> parseIsoMillis(message.timestamp)?.let { it >= cutoff } ?: false }
        .takeLast(CHAT_STORED_MESSAGES_MAX)
}

fun chatExpiryMs(nowMs: Long): Long = nowMs + CHAT_RETENTION_MS

/** Reads the `messages` field; anything that is not the shared shape is ignored, as on web. */
fun parseStoredChatMessages(raw: Any?): List<StoredChatMessage> =
    (raw as? List<*>).orEmpty().mapNotNull { entry ->
        val map = entry as? Map<*, *> ?: return@mapNotNull null
        val id = map["id"] as? String ?: return@mapNotNull null
        val text = map["text"] as? String ?: return@mapNotNull null
        val isBot = map["isBot"] as? Boolean ?: return@mapNotNull null
        val timestamp = map["timestamp"] as? String ?: return@mapNotNull null
        StoredChatMessage(id = id, text = text, isBot = isBot, timestamp = timestamp)
    }

fun toStoredChatMessage(message: ChatMessage): StoredChatMessage =
    StoredChatMessage(
        id = message.id.toString(),
        text = message.text,
        isBot = message.sender == ChatSender.Bot,
        timestamp = Instant.ofEpochMilli(message.timestamp).toString()
    )

/**
 * Restores saved messages into the chat list. Ids are renumbered 1..n: the list is keyed by id, and
 * a history written by both platforms is not guaranteed to have unique numeric ids.
 */
fun restoreChatMessages(stored: List<StoredChatMessage>): List<ChatMessage> =
    stored.mapIndexed { index, message ->
        ChatMessage(
            id = index + 1,
            sender = if (message.isBot) ChatSender.Bot else ChatSender.User,
            text = message.text,
            timestamp = parseIsoMillis(message.timestamp) ?: 0L
        )
    }

/** The Firestore document body, exactly as web writes it. */
fun chatHistoryFields(messages: List<StoredChatMessage>, nowMs: Long): Map<String, Any> =
    mapOf(
        "messages" to pruneChatMessages(messages, nowMs).map {
            mapOf("id" to it.id, "text" to it.text, "isBot" to it.isBot, "timestamp" to it.timestamp)
        }
    )
