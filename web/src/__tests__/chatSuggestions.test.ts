import { describe, it, expect } from 'vitest';
import { CHAT_SUGGESTIONS, FORBIDDEN_SUGGESTION_VERBS } from '@/lib/chatSuggestions';

/**
 * C31 — the suggestion chips on the Philip chat input.
 *
 * The interesting property here is not that the list has five entries; it is the safety rule. A
 * starter chip is what someone taps while still working out what the assistant does, so it must
 * never be one tap away from an action that cancels, escalates or submits something. Philip has
 * all three, and they are deliberately absent from the chips while staying reachable by typing.
 *
 * That rule is easy to erode: "Cancel my appointment" is an obviously useful prompt and would look
 * perfectly reasonable in review. The test is what makes adding it fail rather than merely look
 * questionable.
 */
describe('CHAT_SUGGESTIONS', () => {
  it('never suggests a destructive or committing action', () => {
    for (const suggestion of CHAT_SUGGESTIONS) {
      for (const verb of FORBIDDEN_SUGGESTION_VERBS) {
        expect(
          suggestion.toLowerCase().includes(verb),
          `"${suggestion}" contains "${verb}" — a starter chip must not put a committing action one tap away`
        ).toBe(false);
      }
    }
  });

  it('offers a usable set without crowding the input', () => {
    // Too few and it does not convey breadth; too many and the row wraps over the conversation on
    // a phone, which is the surface this matters most on.
    expect(CHAT_SUGGESTIONS.length).toBeGreaterThanOrEqual(3);
    expect(CHAT_SUGGESTIONS.length).toBeLessThanOrEqual(6);
  });

  it('keeps each suggestion short enough to read as a chip', () => {
    for (const suggestion of CHAT_SUGGESTIONS) {
      expect(suggestion.length, `"${suggestion}" is long enough to wrap or truncate`).toBeLessThanOrEqual(32);
    }
  });

  it('has no duplicates', () => {
    expect(new Set(CHAT_SUGGESTIONS).size).toBe(CHAT_SUGGESTIONS.length);
  });
});
