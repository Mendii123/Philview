/**
 * The conversation both clients send, made safe and truthful for the model (Philip Grounded Core Plan,
 * request-flow step 3). Replaces the two byte-identical normalizeHistory copies in the routes.
 *
 * - Caps: the last HISTORY_TURNS turns, HISTORY_ITEM_CHARS each, HISTORY_TOTAL_CHARS in all.
 * - Screen announcements ("Taking you to ...") are facts about the screen, not Philip's words, and are
 *   dropped (`isActionAnnouncement(content)`), as before.
 * - A confirmation bubble ("<reply>\n\nProceed with: X? (yes/no)") is REWRITTEN, not deleted, so the
 *   model remembers what it proposed: "<reply> (I asked the customer to confirm: X.)". Both clients
 *   still delete it before sending today (fixed client-side in Phases 3 and 5); this handles what the
 *   installed apps send.
 * - A bare yes/no whose question is missing is dropped (it cannot be interpreted).
 * - A trailing copy of the current message is dropped (installed Android v1.10.3 sends it twice).
 */
import { isActionAnnouncement } from '@/lib/chatAnnouncements';
import { HISTORY_ITEM_CHARS, HISTORY_TOTAL_CHARS, HISTORY_TURNS, MESSAGE_CHARS } from './config';
import { normalizeText } from './text';

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

/** The current message, trimmed and capped. */
export function clampChatInput(message: unknown): string {
  if (typeof message !== 'string') return '';
  return message.trim().slice(0, MESSAGE_CHARS).trim();
}

/** Marker every rewritten confirmation turn carries (G1 and the history test read it). */
export const CONFIRMATION_REWRITE_MARKER = 'I asked the customer to confirm:';

const PROCEED_MARK = 'proceed with:';
const YES_NO_TAIL = '(yes/no)';
/**
 * History comes from the client and is not trusted. Every item is cut to this length, and the array to
 * RAW_HISTORY_ITEMS, BEFORE anything scans it: the earlier one-regex rewrite was quadratic on a long
 * run of whitespace, so one unauthenticated request could block the instance's event loop for seconds.
 */
const RAW_ITEM_CHARS = HISTORY_ITEM_CHARS * 2;
const RAW_HISTORY_ITEMS = HISTORY_TURNS * 3;

/** '<reply>\n\nProceed with: X? (yes/no)' -> '<reply> (I asked the customer to confirm: X.)'. Linear time. */
export function rewriteConfirmationTurn(content: string): string {
  const text = content.trim();
  const lower = text.toLowerCase();
  const at = lower.indexOf(PROCEED_MARK);
  if (at === -1 || !lower.endsWith(YES_NO_TAIL)) return content;
  const reply = text.slice(0, at).trim();
  let what = text.slice(at + PROCEED_MARK.length, text.length - YES_NO_TAIL.length).trim();
  while (what.endsWith('?') || what.endsWith('.')) what = what.slice(0, -1).trimEnd();
  if (!what) return content;
  const note = `(${CONFIRMATION_REWRITE_MARKER} ${what}.)`;
  return reply ? `${reply} ${note}` : note;
}

const YES_NO = new Set([
  'yes', 'y', 'yep', 'yeah', 'yes please', 'ok', 'okay', 'sure', 'confirm', 'go ahead', 'oo', 'opo', 'sige', 'sige po',
  'no', 'n', 'nope', 'no thanks', 'cancel', 'hindi', 'huwag', 'wag', 'ayoko', 'stop',
]);

/** A short reply that only means yes or no. */
export function isBareYesNo(text: string): boolean {
  const t = normalizeText(text).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return YES_NO.has(t);
}

const hasQuestion = (content: string) =>
  content.includes('?') || content.includes(CONFIRMATION_REWRITE_MARKER);

export function normalizeHistory(raw: unknown, currentMessage = ''): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: ChatTurn[] = [];
  for (const item of raw.slice(-RAW_HISTORY_ITEMS)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { role?: unknown; content?: unknown };
    const role = record.role === 'assistant' || record.role === 'user' ? record.role : null;
    let content = typeof record.content === 'string' ? record.content.slice(0, RAW_ITEM_CHARS).trim() : '';
    if (!role || !content) continue;
    const lower = content.toLowerCase();
    if (lower.includes('please reply with') || lower === 'okay, working on that now.' || isActionAnnouncement(content)) {
      continue;
    }
    if (lower.includes('proceed with:')) {
      if (role !== 'assistant') continue;
      content = rewriteConfirmationTurn(content);
      if (content.toLowerCase().includes('proceed with:')) continue;
    }
    cleaned.push({ role, content: content.slice(0, HISTORY_ITEM_CHARS) });
  }

  // Drop a bare yes/no whose question is missing (the clients deleted the bubble it answered).
  const coherent = cleaned.filter((turn, i) => {
    if (turn.role !== 'user' || !isBareYesNo(turn.content)) return true;
    const previous = cleaned[i - 1];
    return previous !== undefined && previous.role === 'assistant' && hasQuestion(previous.content);
  });

  // Drop a trailing duplicate of the current message.
  // History items are cut to HISTORY_ITEM_CHARS, so the comparison is made on the same cut.
  const current = currentMessage.trim().slice(0, HISTORY_ITEM_CHARS);
  const last = coherent[coherent.length - 1];
  const deduped = last && last.role === 'user' && current !== '' && last.content === current ? coherent.slice(0, -1) : coherent;

  const recent = deduped.slice(-HISTORY_TURNS);
  let total = recent.reduce((sum, turn) => sum + turn.content.length, 0);
  while (recent.length > 0 && total > HISTORY_TOTAL_CHARS) {
    total -= recent.shift()?.content.length ?? 0;
  }
  return recent;
}
