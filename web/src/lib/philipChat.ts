/**
 * The cross-component signal that opens Philip's chat bubble.
 *
 * B71: inquiring is supposed to go through Philip first, with direct staff contact ("Get in Touch")
 * reserved for what he genuinely can't answer (`escalate_inquiry`) -- but `PropertyDetailPage`'s
 * "Inquire" button navigated straight to the public Contact form, skipping Philip entirely.
 * `Chatbot` is mounted once at the `AppShell` layout level for a client or a signed-out visitor and owns its
 * own `isOpen` state, so a page with no reference to that instance needs a way to open it. A
 * `CustomEvent` is the lightest cross-component signal that doesn't require lifting `isOpen` into a
 * shared context. `prefill`, if given, seeds the input so the customer doesn't have to restate what
 * they were looking at.
 *
 * **This lives in `src/lib/` rather than in `Chatbot.tsx` for a bundling reason, not a tidiness
 * one.** `Chatbot` is a `next/dynamic` import in `AppShell` precisely so its ~31 KB (plus the chat
 * pipeline it pulls in) stays out of the first load. While this function was exported from
 * `Chatbot.tsx`, `PropertyDetailPage`'s one-line import dragged the whole component back into the
 * graph and silently undid that split for anyone opening a property. Keep the caller-facing signal
 * here; keep the listener in the component.
 */
export const OPEN_CHAT_EVENT = 'philview:open-chat';

/**
 * Who gets which call to action for Philip outside the widget itself (the homepage band).
 * The widget mounts for a client and a signed-out visitor (2026-10-31), so both can `chat`; signed-in
 * staff have no widget and get `none`.
 */
export type PhilipAccess = 'chat' | 'none';

export function philipAccessFor(role: string | null | undefined): PhilipAccess {
  if (!role) return 'chat';
  return role === 'client' ? 'chat' : 'none';
}

/**
 * Bumped at sign-out, so `Chatbot` does not resume its same-tab message cache for the next sign-in
 * (QG-15). It lives here for the bundling reason above: `useAuthSession` runs on every route.
 */
let chatSession = 0;
export const currentChatSession = (): number => chatSession;
export function endChatSession(): void {
  chatSession += 1;
}

export function openPhilipChat(prefill?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ prefill?: string }>(OPEN_CHAT_EVENT, { detail: { prefill } }),
  );
}

/**
 * The way a PAGE reports back into Philip's conversation: the result of something Philip started
 * (an appointment request that was really saved, or really failed). Bench, 2026-10-02: after he
 * confirmed an appointment Philip filled the form, sent the request and said nothing.
 *
 * A queue plus an event, not an event alone: the action that leads here navigates, which REMOUNTS
 * the chat widget, so a result can arrive while no listener exists. `tellPhilipChat()` always
 * queues; the widget drains the queue on mount and whenever the event fires, so a note is shown
 * exactly once either way. Module state, so it lasts the page load and no longer.
 */
export const PHILIP_NOTE_EVENT = 'philview:philip-note';

const pendingPhilipNotes: string[] = [];

export function tellPhilipChat(text: string): void {
  if (typeof window === 'undefined' || !text.trim()) return;
  pendingPhilipNotes.push(text.trim());
  window.dispatchEvent(new Event(PHILIP_NOTE_EVENT));
}

/** Empties the queue and returns what was in it. Called by the chat widget only. */
export function takePhilipNotes(): string[] {
  return pendingPhilipNotes.splice(0, pendingPhilipNotes.length);
}
