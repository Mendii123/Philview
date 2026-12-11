import { describe, it, expect } from 'vitest';
import { DAILY_MESSAGES_SIGNED_IN } from '@/lib/philip/config';
import { usageLimitReply } from '@/lib/philip/usageLimit';

describe('usageLimitReply', () => {
  it('explains the signed-in daily cap: how many, why, when it resets, what still works', () => {
    const text = usageLimitReply('daily', true);
    expect(text).toContain(`today's ${DAILY_MESSAGES_SIGNED_IN} messages`);
    expect(text).toContain('keeps Philip available for every customer');
    expect(text).toContain('resets at midnight (Philippine time)');
    // No "send an inquiry": an inquiry is only ever made by Philip (Bench, 2026-10-24).
    expect(text).toMatch(/browse properties.*book a viewing.*contact our office/);
    expect(text).not.toMatch(/inquiry/);
  });

  it('tells a visitor that signing in raises the cap', () => {
    const text = usageLimitReply('daily', false);
    expect(text).toContain("today's 30 messages");
    expect(text).toContain(`Signing in gives you ${DAILY_MESSAGES_SIGNED_IN} messages a day`);
  });

  it('keeps the burst wording for the per-minute limit', () => {
    expect(usageLimitReply('minute', true)).toMatch(/a bit too quickly/);
  });
});
