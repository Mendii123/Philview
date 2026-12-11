import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * B83. The notification bell needs a composite index, and **an index that exists only in the
 * Firebase project is invisible to review and unrecreatable from a clean checkout** — which is
 * exactly why this project had gone its whole life with no `firestore.indexes.json`, sorting
 * everything client-side instead.
 *
 * Declaring the index is only half of it: the file does nothing unless `firebase.json` points at
 * it, and a `firebase deploy --only firestore:indexes` against an unwired config silently deploys
 * nothing. This test pins both halves, plus the index's exact shape — the field order in a
 * composite index is significant, so `createdAt DESC` before `uid ASC` would not serve the query.
 *
 * Reads both files as source text, the same arrangement the rules suites use: there is no
 * build-time link between a Firebase config file and the TypeScript that depends on it.
 */

const ROOT = process.cwd();
const firebaseConfig = JSON.parse(readFileSync(join(ROOT, 'firebase.json'), 'utf8'));
const indexesPath = join(ROOT, 'firestore.indexes.json');
const indexes = JSON.parse(readFileSync(indexesPath, 'utf8'));

describe('firestore.indexes.json (B83)', () => {
  it('is wired into firebase.json, or deploying it is a silent no-op', () => {
    expect(firebaseConfig.firestore?.indexes).toBe('firestore.indexes.json');
  });

  it('still declares the rules file alongside it', () => {
    // Control: rewriting the firestore block is how the indexes key got added, and dropping `rules`
    // in the process would stop rules deploying without any other test noticing.
    expect(firebaseConfig.firestore?.rules).toBe('firestore.rules');
  });

  it('declares the notifications index the bell query needs', () => {
    const found = indexes.indexes.find(
      (i: { collectionGroup: string }) => i.collectionGroup === 'notifications'
    );
    expect(found, 'no notifications index declared').toBeTruthy();
    expect(found.queryScope).toBe('COLLECTION');
    // Order matters: the equality field must come first, then the ordered field.
    expect(found.fields).toEqual([
      { fieldPath: 'uid', order: 'ASCENDING' },
      { fieldPath: 'createdAt', order: 'DESCENDING' },
    ]);
  });

  it('declares the rateLimits TTL field override, so --force cannot silently delete it', () => {
    // Found the moment the first index deploy ran: the CLI reported "there are 1 field overrides
    // defined in your project that are not present in your firestore indexes file. To delete them,
    // run this command with the --force flag."
    //
    // That override IS the `rateLimits.expiresAt` TTL policy, which is the only thing stopping that
    // collection growing by one document per caller per minute forever. Before this file existed it
    // was unreachable from the repo and could only be lost by hand; now it is one `--force` away.
    // Declaring it here means a forced deploy REPLICATES it instead of removing it.
    const ttl = indexes.fieldOverrides.find(
      (f: { collectionGroup: string; fieldPath: string }) =>
        f.collectionGroup === 'rateLimits' && f.fieldPath === 'expiresAt'
    );
    expect(ttl, 'rateLimits.expiresAt TTL override missing').toBeTruthy();
    expect(ttl.ttl).toBe(true);
  });

  it('AppShell orders before it limits, and keeps a fallback for a missing index', () => {
    const appShell = readFileSync(join(ROOT, 'src', 'components', 'AppShell.tsx'), 'utf8');
    const orderIdx = appShell.indexOf('orderBy("createdAt", "desc")');
    const limitIdx = appShell.indexOf('limit(50)', orderIdx);
    expect(orderIdx, 'bell query must order by createdAt').toBeGreaterThan(-1);
    expect(limitIdx, 'limit must follow orderBy, not precede it').toBeGreaterThan(orderIdx);
    // A missing or still-building index fails at runtime, not at build time. Without this branch
    // the bell would render empty -- strictly worse than the bug B83 fixed.
    expect(appShell).toContain('failed-precondition');
  });
});
