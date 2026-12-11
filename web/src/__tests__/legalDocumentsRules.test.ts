import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * legalDocuments/ holds the Terms and Privacy Policy that Android renders.
 *
 * Read must be PUBLIC: a signed-out person has to be able to read the Terms before signing up,
 * and Android's sign-up screen opens them before any account exists. Write must be closed to
 * every client: only the Admin SDK seed (scripts/seed-legal.js) writes legal text. This is
 * deliberately stricter than faqs/ (`allow write: if isPrivileged()`).
 *
 * Like the other rules suites, this pins STRUCTURE, not behaviour, and says nothing about what is
 * deployed — only re-fetching the live ruleset does (B50/B80).
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

function legalBlock(): string {
  const start = rules.indexOf('match /legalDocuments/{docId}');
  expect(start, 'legalDocuments rule block not found').toBeGreaterThan(-1);
  const open = rules.indexOf('{', start + 'match /legalDocuments/{docId}'.length);
  return rules.slice(start, rules.indexOf('}', open) + 1);
}

describe('legalDocuments rules', () => {
  it('lets anyone read, including signed-out visitors', () => {
    expect(legalBlock()).toContain('allow read: if true;');
  });

  it('closes every client write', () => {
    expect(legalBlock()).toContain('allow write: if false;');
    expect(legalBlock()).not.toMatch(/isPrivileged|isStaff|isSignedIn|isAccountant/);
  });
});
