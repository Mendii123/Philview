import { describe, expect, it } from 'vitest';
import { CHAT_THINKING_STEPS, chatThinkingLabel } from '@/lib/chatThinking';

describe('chatThinkingLabel', () => {
  it('moves on with the clock and counts seconds from 2 s', () => {
    expect(chatThinkingLabel(0)).toBe('Philip is reading your message...');
    expect(chatThinkingLabel(1_999)).toBe('Philip is reading your message...');
    expect(chatThinkingLabel(2_000)).toBe('Checking our listings and your records... 2s');
    expect(chatThinkingLabel(6_500)).toBe('Philip is working out your answer... 6s');
    expect(chatThinkingLabel(21_000)).toBe('Still working on it. Thanks for waiting... 21s');
    expect(chatThinkingLabel(44_000)).toBe('This one is taking longer than usual... 44s');
  });

  // Android's ChatThinkingTest pins the same literals: change both in one pass.
  it('keeps the steps Android mirrors', () => {
    expect(CHAT_THINKING_STEPS.map((s) => s.fromMs)).toEqual([0, 2_000, 6_000, 20_000, 32_000]);
  });
});
