import { Timestamp, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebaseClient';
import {
  CURRENT_CHAT_SESSION_ID,
  PAST_CONVERSATIONS_MAX,
  type StoredChatMessage,
  chatExpiryMs,
  conversationTitle,
  hasCustomerMessages,
  isStoredChatMessage,
  pruneChatMessages,
} from './chatRetention';

/**
 * Philip's saved conversations, shared with the Android app (see `src/lib/chatRetention.ts` for the
 * document shapes, the 90-day retention and the TTL).
 */
export type StoredMessage = StoredChatMessage;

export interface PastConversation {
  id: string;
  title: string;
  updatedAtMs: number;
}

function sessionsRef(uid: string) {
  return collection(db, 'users', uid, 'chat_sessions');
}

function historyRef(uid: string) {
  return doc(db, 'users', uid, 'chat_sessions', CURRENT_CHAT_SESSION_ID);
}

function readMessages(data: Record<string, unknown> | undefined, nowMs: number): StoredMessage[] {
  if (!data || !Array.isArray(data.messages)) return [];
  return pruneChatMessages((data.messages as unknown[]).filter(isStoredChatMessage), nowMs);
}

function sessionDoc(messages: StoredMessage[], nowMs: number, title?: string) {
  return {
    messages: pruneChatMessages(messages, nowMs),
    ...(title ? { title } : {}),
    updatedAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(chatExpiryMs(nowMs)),
  };
}

export async function loadChatHistory(uid: string): Promise<StoredMessage[]> {
  try {
    const snap = await getDoc(historyRef(uid));
    if (!snap.exists()) return [];
    return readMessages(snap.data({ serverTimestamps: 'estimate' }), Date.now());
  } catch {
    return [];
  }
}

export async function saveChatHistory(uid: string, messages: StoredMessage[]): Promise<void> {
  await setDoc(historyRef(uid), sessionDoc(messages, Date.now()));
}

/** Past conversations, newest first. Empty ones (nothing left after the 90-day pruning) are skipped. */
export async function listPastConversations(uid: string): Promise<PastConversation[]> {
  const nowMs = Date.now();
  const snap = await getDocs(sessionsRef(uid));
  const past: PastConversation[] = [];
  snap.forEach((d) => {
    if (d.id === CURRENT_CHAT_SESSION_ID) return;
    const data = d.data({ serverTimestamps: 'estimate' });
    const messages = readMessages(data, nowMs);
    if (!hasCustomerMessages(messages)) return;
    const updatedAt = data.updatedAt as Timestamp | null | undefined;
    const lastMessageMs = Date.parse(messages[messages.length - 1].timestamp);
    past.push({
      id: d.id,
      title: typeof data.title === 'string' && data.title.trim() ? data.title : conversationTitle(messages),
      updatedAtMs: typeof updatedAt?.toMillis === 'function' ? updatedAt.toMillis() : lastMessageMs,
    });
  });
  return past.sort((a, b) => b.updatedAtMs - a.updatedAtMs).slice(0, PAST_CONVERSATIONS_MAX);
}

/**
 * "New conversation": keeps the active conversation as a past one (when the customer said anything)
 * and empties `current`. The caller then shows a fresh greeting, which its save effect writes back.
 */
export async function startNewConversation(uid: string, currentMessages: StoredMessage[]): Promise<void> {
  const nowMs = Date.now();
  const batch = writeBatch(db);
  if (hasCustomerMessages(currentMessages)) {
    batch.set(doc(sessionsRef(uid)), sessionDoc(currentMessages, nowMs, conversationTitle(currentMessages)));
  }
  batch.delete(historyRef(uid));
  await batch.commit();
}

/**
 * Sign-out (team QA 2026-11-01, QG-15): the active conversation becomes a past one, so the next
 * sign-in opens on a fresh greeting. Must run BEFORE `signOut()`: the rules allow only the owner.
 */
export async function archiveCurrentConversation(uid: string): Promise<void> {
  const stored = await loadChatHistory(uid);
  if (stored.length > 0) await startNewConversation(uid, stored);
}

/**
 * Continues a past conversation: it becomes the active one on both platforms, and the conversation
 * it replaces is kept as a past one. One batch, so a failure leaves both where they were. Returns
 * the reopened messages for the caller to show.
 */
export async function openPastConversation(
  uid: string,
  conversationId: string,
  currentMessages: StoredMessage[],
): Promise<StoredMessage[]> {
  if (conversationId === CURRENT_CHAT_SESSION_ID) throw new Error('That conversation is already open.');
  const nowMs = Date.now();
  const pastRef = doc(sessionsRef(uid), conversationId);
  const snap = await getDoc(pastRef);
  if (!snap.exists()) throw new Error('That conversation is no longer saved.');
  const reopened = readMessages(snap.data({ serverTimestamps: 'estimate' }), nowMs);

  const batch = writeBatch(db);
  if (hasCustomerMessages(currentMessages)) {
    batch.set(doc(sessionsRef(uid)), sessionDoc(currentMessages, nowMs, conversationTitle(currentMessages)));
  }
  batch.set(historyRef(uid), sessionDoc(reopened, nowMs));
  batch.delete(pastRef);
  await batch.commit();
  return reopened;
}

/** Deletes one past conversation on every platform. The active one is never deleted this way. */
export async function deletePastConversation(uid: string, conversationId: string): Promise<void> {
  if (conversationId === CURRENT_CHAT_SESSION_ID) return;
  await deleteDoc(doc(sessionsRef(uid), conversationId));
}
