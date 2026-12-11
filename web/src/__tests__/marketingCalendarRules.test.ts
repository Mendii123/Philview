import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `venues` and `marketingEvents` (backlog §6, the Marketing Coordinator calendar).
 *
 * Kept as their own collections rather than folded into `appointments` — its status/type strings
 * are a cross-platform contract Android reads directly, and these two carry statuses
 * (`Rescheduled`, `No-show`) Android's own tests don't expect. See the design spec.
 *
 * Like `wishlistRules.test.ts`, this parses the file rather than running the emulator, so it pins
 * STRUCTURE, not behaviour — only a live-ruleset re-fetch after deploy proves it is actually live.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

function block(matchLine: string): string {
  const start = rules.indexOf(matchLine);
  expect(start, `${matchLine} not found`).toBeGreaterThan(-1);
  const end = rules.indexOf('}', rules.indexOf('{', start + matchLine.length));
  return rules.slice(start, end + 1);
}

describe('venues rules', () => {
  it('lets any staff member read', () => {
    expect(block('match /venues/{venueId}')).toContain('allow read: if isStaff();');
  });

  it('restricts write to marketing or privileged roles', () => {
    const b = block('match /venues/{venueId}');
    expect(b).toContain('allow create, update, delete: if isRole("marketing") || isPrivileged();');
  });
});

describe('marketingEvents rules', () => {
  it('lets any staff member read', () => {
    expect(block('match /marketingEvents/{eventId}')).toContain('allow read: if isStaff();');
  });

  it('restricts write to marketing or privileged roles', () => {
    const b = block('match /marketingEvents/{eventId}');
    expect(b).toContain('allow create, update, delete: if isRole("marketing") || isPrivileged();');
  });
});
