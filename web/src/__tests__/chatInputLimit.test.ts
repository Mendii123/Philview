import { describe, it, expect } from 'vitest';
import { CHAT_INPUT_MAX, chatInputLimit } from '@/lib/chatInputLimit';
import { MESSAGE_CHARS } from '@/lib/philip/config';

describe('chatInputLimit', () => {
  it('matches the number the server cuts at', () => {
    expect(CHAT_INPUT_MAX).toBe(MESSAGE_CHARS);
  });

  it('says nothing for an ordinary message', () => {
    expect(chatInputLimit('how much is Tierra Vista?')).toEqual({ note: null, tooLong: false });
    expect(chatInputLimit('a'.repeat(1799))).toEqual({ note: null, tooLong: false });
  });

  it('shows the count near the limit, and exactly at it the message can still be sent', () => {
    expect(chatInputLimit('a'.repeat(1800))).toEqual({ note: '1,800 / 2,000', tooLong: false });
    expect(chatInputLimit('a'.repeat(2000))).toEqual({ note: '2,000 / 2,000', tooLong: false });
  });

  it('refuses past the limit and says by how much', () => {
    expect(chatInputLimit('a'.repeat(2001))).toEqual({ note: 'Too long by 1 character. Shorten it to send.', tooLong: true });
    expect(chatInputLimit('a'.repeat(3500)).note).toBe('Too long by 1,500 characters. Shorten it to send.');
  });

  it('counts as the server does, without the spaces around the message', () => {
    expect(chatInputLimit(`  ${'a'.repeat(2000)}  `).tooLong).toBe(false);
  });
});
