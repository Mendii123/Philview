import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Like the other rules suites (`storageRules`, `wishlistRules`, `propertyNotesRules`,
 * `propertyLayoutRules`, `marketingCalendarRules`, `correspondenceHistoryRules`,
 * `legalDocumentsRules`), this parses the rules FILE and pins **structure, not behaviour**.
 * A green run says nothing about what is deployed — only re-fetching the live ruleset does
 * that, and `firebase deploy --only firestore:rules` is required before the feature works even
 * in local dev, because `npm run dev` talks to production Firestore.
 *
 * Two invariants matter here and they pull in opposite directions, which is why both are pinned:
 * the lot map must be readable by a **signed-out** visitor (it is marketing material, and the
 * whole point is showing which parcels are free before someone signs up), and lot status must be
 * **staff-write only** (it is business data a customer must never be able to flip).
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

const lotsBlock = (() => {
  const start = rules.indexOf('match /lots/{lotId}');
  if (start === -1) return '';
  const end = rules.indexOf('}', rules.indexOf('allow delete', start));
  return rules.slice(start, end + 1);
})();

describe('firestore.rules — lots/', () => {
  it('declares a lots collection', () => {
    expect(lotsBlock).not.toBe('');
  });

  it('is publicly readable, so a signed-out visitor sees the site plan', () => {
    expect(lotsBlock).toMatch(/allow read:\s*if true;/);
  });

  it('restricts writes to staff', () => {
    expect(lotsBlock).toMatch(/allow create, update:\s*if isStaff\(\);/);
  });

  it('gives the Accountant only a lot with no house and no holder', () => {
    const block = lotsBlock.replace(/\s+/g, ' ');
    expect(block).toContain('allow delete: if isPrivileged()');
    expect(block).toContain('isRole("accountant") && resource.data.get("propertyId", null) == null');
    expect(block).toContain('resource.data.get("status", "") in ["available", "not-available"]');
  });

  it('never grants a blanket write next to the public read', () => {
    // The tidy one-line `allow read, write: if true;` is the regression this file exists to
    // fail — it would let any visitor mark every parcel sold. Same shape as the
    // propertyLayoutRules guard.
    expect(lotsBlock).not.toMatch(/allow read,\s*write:/);
    expect(lotsBlock).not.toMatch(/allow write:\s*if true;/);
  });
});
