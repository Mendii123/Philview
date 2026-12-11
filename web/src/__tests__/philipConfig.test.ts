import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as config from '@/lib/philip/config';
import { createDeadline, formatPeso, manilaDateIso, manilaDateIsoPlusDays, manilaWeekday, raceWithTimeout, turnDeadlineMs } from '@/lib/philip/time';

// Philip Grounded Core Plan: every bound lives in src/lib/philip/config.ts and is pinned here, so a
// change is deliberate. Values that move together with Android (MAX_TOKENS, HISTORY_TURNS) are marked.
describe('Philip config (pinned)', () => {
  it('time budget', () => {
    expect(config.TURN_DEADLINE_MS).toBe(40_000);
    expect(config.COLD_TURN_DEADLINE_MS).toBe(37_000);
    expect(config.MIN_MS_TO_START_CALL).toBe(4_000);
    // No per-call cap (2026-11-19): each route's first call gets the whole turn; evidence in mobile-agent/route.ts.
    expect('MODEL_CALL_CAP_MS' in config).toBe(false);
    // Android aborts at 45 s in every installed APK; the server must answer first.
    expect(config.TURN_DEADLINE_MS).toBeLessThan(45_000);
    expect(config.IDENTITY_TIMEOUT_MS).toBe(3_000);
    expect(config.RATE_LIMIT_TIMEOUT_MS).toBe(1_500);
    expect(config.FACTS_TIMEOUT_MS).toBe(2_000);
    // Red team: a cold instance waits for the catalogue instead of answering "I couldn't check".
    expect(config.PUBLIC_FACTS_COLD_WAIT_MS).toBeGreaterThan(config.FACTS_TIMEOUT_MS);
    expect(config.PUBLIC_FACTS_COLD_WAIT_MS + config.MIN_MS_TO_START_CALL).toBeLessThan(config.TURN_DEADLINE_MS);
  });

  it('usage limits (Bench, 2026-10-03), with exhibit mode off by default', () => {
    expect(config.PHILIP_EXHIBIT_MODE).toBe(false);
    expect(config.MESSAGES_PER_MINUTE).toBe(20);
    expect(config.DAILY_MESSAGES_SIGNED_IN).toBe(200);
    expect(config.DAILY_MESSAGES_GUEST).toBe(30);
    expect(config.SITE_DAILY_MODEL_TURNS_SIGNED_IN).toBe(200);
    expect(config.SITE_DAILY_MODEL_TURNS_GUEST).toBe(15);
  });

  it('exhibit mode (Bench, 2026-11-09) raises only the three shared-demo-client limits', async () => {
    for (const [value, on] of [['true', true], ['1', false], ['false', false]] as const) {
      vi.stubEnv('PHILIP_EXHIBIT_MODE', value);
      vi.resetModules();
      const exhibit = await import('@/lib/philip/config');
      expect(exhibit.PHILIP_EXHIBIT_MODE, value).toBe(on);
      expect(exhibit.MESSAGES_PER_MINUTE, value).toBe(on ? 60 : 20);
      expect(exhibit.DAILY_MESSAGES_SIGNED_IN, value).toBe(on ? 2_000 : 200);
      expect(exhibit.SITE_DAILY_MODEL_TURNS_SIGNED_IN, value).toBe(on ? 1_000 : 200);
      // Guests are untouched: the exhibit traffic is the signed-in demo client.
      expect(exhibit.DAILY_MESSAGES_GUEST, value).toBe(30);
      expect(exhibit.SITE_DAILY_MODEL_TURNS_GUEST, value).toBe(15);
    }
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('apphosting.yaml does not switch exhibit mode on (it is set only for the exhibit day)', () => {
    const yaml = readFileSync(join(process.cwd(), 'apphosting.yaml'), 'utf8');
    expect(yaml).not.toMatch(/PHILIP_EXHIBIT_MODE/);
  });

  it('model parameters (MAX_TOKENS and HISTORY_TURNS move with Android)', () => {
    expect(config.MAX_TOKENS).toBe(900);
    expect(config.TEMPERATURE).toBe(0.2);
    expect(config.TOP_P).toBe(0.8);
    expect(config.HISTORY_TURNS).toBe(20);
  });

  it('caps and retrieval', () => {
    expect(config.MESSAGE_CHARS).toBe(2_000);
    expect(config.HISTORY_ITEM_CHARS).toBe(1_200);
    expect(config.HISTORY_TOTAL_CHARS).toBe(8_000);
    expect(config.FACTS_CHARS).toBe(20_000);
    expect(config.TOP_K).toBe(4);
    expect(config.TOP_K_WIDE).toBe(8);
    expect(config.CATALOGUE_FULL_CARDS_MAX).toBe(10);
    expect(config.LOTS_LIST_MAX).toBe(40);
    expect(config.CACHE_FRESH_MS).toBe(60_000);
    expect(config.CACHE_STALE_MS).toBe(900_000);
    expect(config.PLACEHOLDER_PRICES).toContain(69_696_969);
  });

  it('apphosting.yaml never turns on the evaluation-only meta field', () => {
    const yaml = readFileSync(join(process.cwd(), 'apphosting.yaml'), 'utf8');
    expect(yaml).not.toMatch(/PHILIP_EVAL_META/);
  });
});

describe('Philip time helpers', () => {
  it('"today" is the Philippine date, not the UTC date (before 08:00 PHT they differ)', () => {
    const lateUtc = new Date('2026-10-02T20:30:00Z'); // 04:30 on 3 October in Manila
    expect(lateUtc.toISOString().slice(0, 10)).toBe('2026-10-02');
    expect(manilaDateIso(lateUtc)).toBe('2026-10-03');
    expect(manilaWeekday(lateUtc)).toBe('Saturday');
    expect(manilaDateIsoPlusDays(lateUtc, 1)).toBe('2026-10-04');
  });

  it('formats pesos without inventing centavos', () => {
    expect(formatPeso(14_500_000)).toBe('PHP 14,500,000');
    expect(formatPeso(104_033.2)).toBe('PHP 104,033.20');
  });

  it('a fresh instance gets the shorter deadline', () => {
    expect(turnDeadlineMs(5)).toBe(config.COLD_TURN_DEADLINE_MS);
    expect(turnDeadlineMs(600)).toBe(config.TURN_DEADLINE_MS);
  });

  it('a deadline hands each call the remaining budget minus the safety margin, optionally capped', () => {
    let now = 1_000;
    const deadline = createDeadline(10_000, () => now);
    expect(deadline.callBudget()).toBe(10_000 - config.DEADLINE_SAFETY_MS);
    expect(deadline.callBudget(3_000)).toBe(3_000);
    now = 10_800;
    expect(deadline.remaining()).toBe(200);
    expect(deadline.callBudget()).toBe(0);
  });

  it('raceWithTimeout never rejects', async () => {
    await expect(raceWithTimeout(Promise.resolve(1), 50)).resolves.toEqual({ ok: true, value: 1 });
    await expect(raceWithTimeout(Promise.reject(new Error('x')), 50)).resolves.toMatchObject({ ok: false, reason: 'error' });
    await expect(raceWithTimeout(new Promise(() => undefined), 5)).resolves.toEqual({ ok: false, reason: 'timeout' });
  });
});
