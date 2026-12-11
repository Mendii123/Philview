import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Private per-staff-member property notes (Broker Properties tab).
 *
 * Mirrors `wishlistRules.test.ts`'s structure -- same subcollection shape, same reasons for a
 * subcollection over a user-document field -- but the staff-access assertion is INVERTED: a
 * wishlist must never grant staff read; this collection is staff-only by design, so the
 * regression to guard against is the opposite one -- a future edit widening it so one staff
 * member can read a colleague's notes (e.g. adding `|| isPrivileged()`), which would turn
 * "private to whoever wrote it" into a shared log without anyone deciding that on purpose.
 *
 * Parses the file rather than running the emulator, so it pins STRUCTURE, not behaviour, and
 * cannot tell you the rules were deployed -- only re-fetching the live ruleset does that.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

function propertyNotesBlock(): string {
  const start = rules.indexOf('match /users/{userId}/propertyNotes/{propertyId}');
  expect(start, 'propertyNotes rule block not found').toBeGreaterThan(-1);
  const end = rules.indexOf('}', rules.indexOf('{', start + 45));
  return rules.slice(start, end + 1);
}

describe('propertyNotes rules', () => {
  it('grants the owning staff member read and write', () => {
    expect(propertyNotesBlock()).toContain('allow read, write: if isSelf(userId) && isStaff();');
  });

  it('is a SUBCOLLECTION keyed by propertyId, not an array on the user document', () => {
    expect(rules).toContain('match /users/{userId}/propertyNotes/{propertyId}');
  });

  it('never widens to let a different staff member read someone else\'s notes', () => {
    // isSelf(userId) is the only thing standing between "private" and "shared" here -- any OR
    // clause (e.g. `|| isPrivileged()`) would let staff read a colleague's notes.
    const block = propertyNotesBlock();
    expect(block).not.toContain('||');
  });

  it('does not admit a propertyNotes field to the self-profile update allowlist', () => {
    const start = rules.indexOf('function selfProfileUpdateAllowed');
    expect(start, 'selfProfileUpdateAllowed not found').toBeGreaterThan(-1);
    const allowlist = rules.slice(start, start + 1200);
    expect(allowlist).not.toContain('propertyNotes');
  });
});
