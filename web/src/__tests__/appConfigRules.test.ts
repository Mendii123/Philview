import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * QA #20 -- appConfig/ holds the Android app's version gate (`appConfig/android`).
 *
 * Read must be PUBLIC: the APK checks the gate at startup, before anyone has signed in, and a gate
 * that only a signed-in user can read is no gate for the person who cannot get past sign-in on a
 * broken build. Write must be closed to every client: only the Admin SDK
 * (`scripts/seed-app-config.js`) writes it, because a writable minimum version is a switch that
 * locks every customer out of the app.
 *
 * Like the other rules suites, this pins STRUCTURE, not behaviour, and says nothing about what is
 * deployed -- `firebase deploy --only firestore:rules` must ship before any APK reads the doc, and
 * only re-fetching the live ruleset proves that it did.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');
const MATCH = 'match /appConfig/{docId}';

/** The `match ... { ... }` block that starts with `header`, in `source`. */
function ruleBlock(source: string, header: string): string {
  const start = source.indexOf(header);
  expect(start, `${header} rule block not found`).toBeGreaterThan(-1);
  const open = source.indexOf('{', start + header.length);
  return source.slice(start, source.indexOf('}', open) + 1);
}

/** Every `match /appConfig...` statement, however its path is spelled. Comments are not rules. */
function appConfigMatches(source: string): string[] {
  const code = source.replace(/\/\/.*$/gm, '');
  return (code.match(/match\s+\/appConfig\b\S*/g) ?? []).map((m) => m.replace(/\s+/g, ' '));
}

describe('appConfig rules (QA #20)', () => {
  it('is matched by exactly ONE statement, under any spelling', () => {
    // Rules blocks are OR'd: a second block (`match /appConfig/android`, `match /appConfig/{id}`)
    // granting a write would open the gate while the block below still read `allow write: if false`.
    expect(appConfigMatches(rules)).toEqual([MATCH]);
  });

  it('lets anyone read, including a signed-out APK at startup', () => {
    expect(ruleBlock(rules, MATCH)).toContain('allow read: if true;');
  });

  it('closes every client write', () => {
    const block = ruleBlock(rules, MATCH);
    expect(block).toContain('allow write: if false;');
    expect(block).not.toMatch(/allow (create|update|delete)/);
    expect(block).not.toMatch(/isPrivileged|isStaff|isSignedIn|isAccountant|isRole|isSelf/);
    // Exactly the two statements, so nothing can be added beside them unnoticed.
    expect(block.match(/\ballow\b/g)).toHaveLength(2);
  });

  it('is not reachable through a wildcard block that grants anything', () => {
    // The only recursive wildcard is the deny-all catch-all; a `{document=**}` that allowed a
    // write would cover appConfig too.
    const code = rules.replace(/\/\/.*$/gm, '');
    const wildcards = code.match(/match\s+\/\{[a-zA-Z]+=\*\*\}\s*\{[^}]*\}/g) ?? [];
    expect(wildcards).toHaveLength(1);
    expect(wildcards[0]).toContain('allow read, write: if false;');
  });

  it('control: the block reader returns a known block with its known contents', () => {
    // If this ever stops matching, the helper above is broken, not the appConfig rule.
    const legal = ruleBlock(rules, 'match /legalDocuments/{docId}');
    expect(legal.startsWith('match /legalDocuments/{docId} {')).toBe(true);
    expect(legal).toContain('allow read: if true;');
    expect(legal).toContain('allow write: if false;');
    expect(legal.trimEnd().endsWith('}')).toBe(true);
    expect(legal).not.toContain('appConfig');
  });

  it('control: the one-statement check catches a second block spelled differently', () => {
    const opened = `${rules}\n    match /appConfig/android { allow write: if isPrivileged(); }\n`;
    expect(appConfigMatches(opened)).toHaveLength(2);
    const renamed = `${rules}\n    match /appConfig/{id} { allow write: if isPrivileged(); }\n`;
    expect(appConfigMatches(renamed)).toHaveLength(2);
    // A comment that mentions the collection is not a rule.
    expect(appConfigMatches(`${rules}\n    // match /appConfig/android is the gate\n`)).toHaveLength(1);
  });
});
