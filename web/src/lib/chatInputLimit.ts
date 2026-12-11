/**
 * Philip's message box (QA 2026-11-01). The box used to stop at the limit with no word said, so a
 * pasted message was cut and sent short. It now takes everything, says how long the message is near
 * the limit, and refuses to send past it, so nothing is ever cut. Mirrored by Android's
 * `util/ChatInputLimit.kt`. `philip/config.ts`' MESSAGE_CHARS is the same number (the test pins it).
 */
export const CHAT_INPUT_MAX = 2000;
const SHOW_COUNT_FROM = 1800;

export function chatInputLimit(text: string): { note: string | null; tooLong: boolean } {
  // Trimmed, as the server counts it.
  const length = text.trim().length;
  if (length > CHAT_INPUT_MAX) {
    return { note: `Too long by ${(length - CHAT_INPUT_MAX).toLocaleString('en-US')} character${length - CHAT_INPUT_MAX === 1 ? '' : 's'}. Shorten it to send.`, tooLong: true };
  }
  if (length >= SHOW_COUNT_FROM) {
    return { note: `${length.toLocaleString('en-US')} / ${CHAT_INPUT_MAX.toLocaleString('en-US')}`, tooLong: false };
  }
  return { note: null, tooLong: false };
}
