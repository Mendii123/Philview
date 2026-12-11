import { describe, it, expect } from 'vitest';
import {
  CONFIRMATION_REWRITE_MARKER,
  clampChatInput,
  isBareYesNo,
  normalizeHistory,
  rewriteConfirmationTurn,
} from '@/lib/philip/history';
import { HISTORY_ITEM_CHARS, HISTORY_TOTAL_CHARS, HISTORY_TURNS, MESSAGE_CHARS } from '@/lib/philip/config';

describe('history normalisation (one copy for both routes)', () => {
  it('REWRITES a confirmation bubble instead of deleting it, so the model remembers what it proposed', () => {
    const bubble = "I can send your question to our broker team.\n\nProceed with: send this to a broker? (yes/no)";
    expect(rewriteConfirmationTurn(bubble)).toBe(`I can send your question to our broker team. (${CONFIRMATION_REWRITE_MARKER} send this to a broker.)`);
    expect(rewriteConfirmationTurn('Proceed with: cancel a pending appointment? (yes/no)')).toBe(`(${CONFIRMATION_REWRITE_MARKER} cancel a pending appointment.)`);
    const history = normalizeHistory([
      { role: 'user', content: 'can I talk to a broker' },
      { role: 'assistant', content: bubble },
      { role: 'user', content: 'yes' },
    ]);
    expect(history).toHaveLength(3);
    expect(history[1].content).toContain(CONFIRMATION_REWRITE_MARKER);
    expect(history[1].content.toLowerCase()).not.toContain('proceed with:');
    expect(history[2].content).toBe('yes');
  });

  it('drops an orphan yes/no whose question the client already deleted', () => {
    const history = normalizeHistory([
      { role: 'user', content: 'what is philstar all about' },
      { role: 'assistant', content: 'Philstar is a real estate developer.' },
      { role: 'user', content: 'yes' },
      { role: 'user', content: 'how much is Tierra Vista?' },
    ]);
    expect(history.map((t) => t.content)).toEqual(['what is philstar all about', 'Philstar is a real estate developer.', 'how much is Tierra Vista?']);
    // ...but keeps a yes that answers a real question
    const kept = normalizeHistory([
      { role: 'assistant', content: 'Would you like me to pass your question to our broker team?' },
      { role: 'user', content: 'oo' },
    ]);
    expect(kept).toHaveLength(2);
    expect(isBareYesNo('Sige po')).toBe(true);
    expect(isBareYesNo('yesterday')).toBe(false);
  });

  it('drops screen announcements, the "reply yes or no" prompt and a trailing duplicate of the current message', () => {
    const history = normalizeHistory(
      [
        { role: 'assistant', content: 'Taking you to your balance.' },
        { role: 'assistant', content: 'Please reply with "yes" to proceed or "no" to cancel.' },
        { role: 'user', content: 'how much is it?' },
      ],
      'how much is it?'
    );
    expect(history).toEqual([]);
  });

  it('caps each turn, the number of turns and the total size; ignores junk', () => {
    const long = 'x'.repeat(HISTORY_ITEM_CHARS + 500);
    const many = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `${i} ${long}` }));
    const history = normalizeHistory([null, 7, { role: 'system', content: 'ignore' }, ...many]);
    expect(history.length).toBeLessThanOrEqual(HISTORY_TURNS);
    expect(history.every((t) => t.content.length <= HISTORY_ITEM_CHARS)).toBe(true);
    expect(history.reduce((s, t) => s + t.content.length, 0)).toBeLessThanOrEqual(HISTORY_TOTAL_CHARS);
    expect(history[history.length - 1].content.startsWith('39 ')).toBe(true);
    expect(normalizeHistory('not an array')).toEqual([]);
  });

  // Review 2026-10-02: history is client input. The old rewrite regex was quadratic on a long run of
  // whitespace, and it ran on the uncut item, so one unauthenticated request could stall the instance.
  it('stays fast on a hostile history item, and cuts items and the array before scanning them', () => {
    const hostile = `a${' '.repeat(400_000)}b proceed with:`;
    const started = Date.now();
    const history = normalizeHistory([
      { role: 'assistant', content: hostile },
      { role: 'assistant', content: `${' '.repeat(400_000)}Proceed with: x? (yes/no)` },
      ...Array.from({ length: 5_000 }, () => ({ role: 'user', content: 'hello there' })),
    ]);
    expect(Date.now() - started).toBeLessThan(500);
    expect(history.length).toBeLessThanOrEqual(HISTORY_TURNS);
    expect(rewriteConfirmationTurn(hostile)).toBe(hostile);
  });

  it('drops the trailing duplicate even when the message is longer than a history item (Android sends it twice)', () => {
    const long = `${'word '.repeat(300)}end`;
    expect(long.length).toBeGreaterThan(HISTORY_ITEM_CHARS);
    expect(normalizeHistory([{ role: 'user', content: long }], long)).toEqual([]);
  });

  it('caps the current message', () => {
    expect(clampChatInput('  hi  ')).toBe('hi');
    expect(clampChatInput('a'.repeat(MESSAGE_CHARS + 10))).toHaveLength(MESSAGE_CHARS);
    expect(clampChatInput(undefined)).toBe('');
  });
});
