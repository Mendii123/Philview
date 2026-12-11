package com.example.philview_mobile.util

/**
 * Customer <-> staff replies on an inquiry or an appointment (team QA 2026-10-25), taking TURNS: after
 * one side replies it waits for the other. Messages live in `{inquiries|appointments}/{id}/responses`
 * (an inquiry's entries without `author` are staff's), and the parent's `nextReplyBy` says whose turn
 * it is. Mirrors web `src/lib/replyThreads.ts`; web's `firestore.rules` enforce the customer's side.
 */
const val REPLY_MAX_LENGTH = 2000
const val FOLLOW_UP_INTERVAL_MS = 24L * 60 * 60 * 1000

enum class ThreadKind(val collection: String) { INQUIRIES("inquiries"), APPOINTMENTS("appointments") }

data class ThreadMessage(
    val id: String,
    val message: String,
    val fromCustomer: Boolean,
    val authorName: String? = null,
    val createdAt: Long? = null
)

data class ThreadState(
    val nextReplyBy: String? = null,
    val status: String? = null,
    val followUpAt: Long? = null
)

/** "client", "staff", or "either". An inquiry starts on staff's turn (the customer asked); an appointment on either. */
fun whoseTurn(kind: ThreadKind, nextReplyBy: String?): String = when (nextReplyBy) {
    "client", "staff" -> nextReplyBy
    else -> if (kind == ThreadKind.INQUIRIES) "staff" else "either"
}

fun customerCanReply(kind: ThreadKind, nextReplyBy: String?): Boolean =
    whoseTurn(kind, nextReplyBy).let { it == "either" || it == "client" }

/** A customer may nudge an open inquiry that waits on staff, once a day (web `canFollowUp`). */
fun canFollowUp(state: ThreadState, nowMs: Long = System.currentTimeMillis()): Boolean {
    if (state.status == "Resolved") return false
    if (whoseTurn(ThreadKind.INQUIRIES, state.nextReplyBy) != "staff") return false
    val last = state.followUpAt ?: return true
    return nowMs - last > FOLLOW_UP_INTERVAL_MS
}
