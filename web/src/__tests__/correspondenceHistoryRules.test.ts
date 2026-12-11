import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * §4.1 / §4.4 of the 2026-08-31 team backlog -- one cross-platform schema decision, not
 * two fixes. `inquiries.response` and `documentRequests.staffNote` are each a single
 * string overwritten on every response, and the latter actively ERASES a prior note via
 * `staffNote ?? ""` on a status change with no note supplied.
 *
 * The fix is an append-only history subcollection alongside each parent, mirroring the
 * shape `propertyLayouts`/`fcmTokens`/`wishlist` already use. The flat field on the
 * parent stays exactly as it was -- the "most recent value" every existing reader on
 * both platforms already relies on -- so this is additive, not a breaking schema change.
 *
 * Like `wishlistRules.test.ts`, this parses the file rather than running the emulator:
 * it pins STRUCTURE, not behaviour, and cannot tell you the rules were deployed. Only
 * re-fetching the live ruleset does that.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

function block(matchLine: string): string {
  const start = rules.indexOf(matchLine);
  expect(start, `${matchLine} not found`).toBeGreaterThan(-1);
  const end = rules.indexOf('}', rules.indexOf('{', start + matchLine.length));
  return rules.slice(start, end + 1);
}

describe('inquiry response history rules (§4.1)', () => {
  const target = 'match /inquiries/{docId}/responses/{responseId}';

  it('is a subcollection of the inquiry, not a field on it', () => {
    expect(rules).toContain(target);
  });

  it('is append-only -- update and delete are always denied', () => {
    expect(block(target)).toContain('allow update, delete: if false;');
  });

  it('lets staff create an entry, and the customer only their own turn\'s reply (team QA 2026-10-25)', () => {
    const b = block(target);
    expect(b).toContain('allow create: if (isStaff() && request.resource.data.get("author", "staff") == "staff") || (');
    expect(b).toContain('replyMessageValid("client")');
  });

  it("lets the inquiry's own owner read it, checked against the PARENT document", () => {
    const b = block(target);
    expect(b).toContain('get(/databases/$(database)/documents/inquiries/$(docId))');
    expect(b).toMatch(/\.data\.userId == request\.auth\.uid/);
  });
});

describe('document request note history rules (§4.4)', () => {
  const target = 'match /documentRequests/{docId}/staffNotes/{noteId}';

  it('is a subcollection of the document request, not a field on it', () => {
    expect(rules).toContain(target);
  });

  it('is append-only -- update and delete are always denied', () => {
    expect(block(target)).toContain('allow update, delete: if false;');
  });

  it('gates create the same way as the parent -- canManageFinancials()', () => {
    expect(block(target)).toContain('allow create: if canManageFinancials();');
  });

  it("lets the request's own owner read it, checked against the PARENT document", () => {
    const b = block(target);
    expect(b).toContain('get(/databases/$(database)/documents/documentRequests/$(docId))');
    expect(b).toMatch(/\.data\.customerId == request\.auth\.uid/);
  });
});
