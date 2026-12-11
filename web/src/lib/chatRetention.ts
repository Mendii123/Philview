/**
 * Philip's saved conversations (QA #21, Bench 2026-10-01; past conversations added 2026-10-02),
 * shared by the website and the Android app, each kept for 90 days.
 *
 * The ACTIVE conversation is `users/{uid}/chat_sessions/current`, which both platforms read and
 * write (an APK that predates past conversations still works: it only ever sees this document).
 * "New conversation" moves it to `chat_sessions/{autoId}` with a `title`; opening a past one swaps
 * it back into `current` and deletes its old copy; a past one can be deleted on its own. Shape:
 *
 *   { messages: [{ id: string, text: string, isBot: boolean, timestamp: ISO-8601 string }],
 *     updatedAt: server timestamp, expiresAt: Timestamp }
 *
 * - Every save drops messages older than `CHAT_RETENTION_DAYS` and keeps at most
 *   `CHAT_STORED_MESSAGES_MAX`, so the document never approaches Firestore's 1 MB limit.
 * - `expiresAt` is pushed 90 days past the last activity on every save, and a Firestore TTL policy
 *   on `chat_sessions.expiresAt` (firestore.indexes.json) deletes a conversation nobody touched for
 *   90 days. The pruning covers active conversations; the TTL covers abandoned ones.
 *
 * **Mirrored on Android** in `util/ChatRetention.kt` with the same constants and the same document
 * shape. There is no build-time link: the tests on each side pin the same literals, so change both
 * in one pass. The Privacy Policy states the 90 days.
 */

export const CHAT_RETENTION_DAYS = 90;
export const CHAT_RETENTION_MS = CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/** The id of the active conversation's document. Every other id under `chat_sessions` is a past one. */
export const CURRENT_CHAT_SESSION_ID = 'current';

/** A past conversation is listed under its first customer message, cut to this many characters. */
export const CHAT_TITLE_MAX_LENGTH = 60;

/** How many past conversations the History list shows (newest first). */
export const PAST_CONVERSATIONS_MAX = 50;

/** Far more than Philip is ever sent (the last 20), and far below Firestore's document limit. */
export const CHAT_STORED_MESSAGES_MAX = 100;

export interface StoredChatMessage {
  id: string;
  text: string;
  isBot: boolean;
  timestamp: string;
}

/** Keeps messages from the last 90 days, newest `CHAT_STORED_MESSAGES_MAX`, in their original order. */
export function pruneChatMessages<T extends { timestamp: string }>(messages: T[], nowMs: number): T[] {
  const cutoff = nowMs - CHAT_RETENTION_MS;
  const recent = messages.filter((m) => {
    const at = Date.parse(m.timestamp);
    // An unreadable timestamp is treated as old: a message we cannot date cannot be kept "for 90 days".
    return Number.isFinite(at) && at >= cutoff;
  });
  return recent.slice(-CHAT_STORED_MESSAGES_MAX);
}

/** When an untouched conversation is deleted by the TTL policy. */
export function chatExpiryMs(nowMs: number): number {
  return nowMs + CHAT_RETENTION_MS;
}

/** Accepts only well-formed stored messages; anything else in the document is ignored. */
export function isStoredChatMessage(m: unknown): m is StoredChatMessage {
  return (
    !!m &&
    typeof m === 'object' &&
    typeof (m as StoredChatMessage).id === 'string' &&
    typeof (m as StoredChatMessage).text === 'string' &&
    typeof (m as StoredChatMessage).isBot === 'boolean' &&
    typeof (m as StoredChatMessage).timestamp === 'string'
  );
}

/** Whether the customer ever said anything -- a conversation that is only Philip's greeting is not worth keeping. */
export function hasCustomerMessages(messages: { isBot: boolean; text: string }[]): boolean {
  return messages.some((m) => !m.isBot && m.text.trim().length > 0);
}

/** A past conversation's name in the History list: its first customer message, on one line. */
export function conversationTitle(messages: { isBot: boolean; text: string }[]): string {
  const first = messages.find((m) => !m.isBot && m.text.trim().length > 0);
  if (!first) return 'Conversation';
  const oneLine = first.text.replace(/\s+/g, ' ').trim();
  return oneLine.length > CHAT_TITLE_MAX_LENGTH
    ? `${oneLine.slice(0, CHAT_TITLE_MAX_LENGTH - 1).trimEnd()}…`
    : oneLine;
}
