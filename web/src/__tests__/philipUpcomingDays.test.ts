import { describe, it, expect } from 'vitest';
import { buildSharedRules } from '@/lib/philip/rules';

describe('Philip shared rules: the next seven days', () => {
  it('names each upcoming weekday with its Manila date, so "Friday" is never counted by the model', () => {
    // Wednesday 2026-11-18, 23:00 Manila (15:00Z)
    const rules = buildSharedRules(new Date('2026-11-18T15:00:00Z'));
    expect(rules).toContain('Today is Wednesday, 2026-11-18');
    expect(rules).toContain(
      'The next seven days: Thursday 2026-11-19, Friday 2026-11-20, Saturday 2026-11-21, Sunday 2026-11-22, Monday 2026-11-23, Tuesday 2026-11-24, Wednesday 2026-11-25.'
    );
  });

  it('uses the Manila date before 08:00 PHT, when UTC is still on the previous day', () => {
    // 2026-11-19 06:00 Manila = 2026-11-18 22:00Z: today is Thursday in Manila
    const rules = buildSharedRules(new Date('2026-11-18T22:00:00Z'));
    expect(rules).toContain('Today is Thursday, 2026-11-19');
    expect(rules).toContain('The next seven days: Friday 2026-11-20,');
  });
});
