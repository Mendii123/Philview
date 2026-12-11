import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Listeners narrowed to the subset their dashboard keeps anyway, so Firestore stops streaming the
 * rest. Each is narrowed ONLY where the query is exactly equivalent to the client-side filter that was
 * already there — the filter stays too, as a belt to the query's braces.
 *
 * Deliberately NOT narrowed (the reason is the point, so it is written down):
 *   - AccountantDashboard `users`: keeps role-less profiles as clients, and `firestore.rules`'
 *     `selfCreateAllowed()` / `staffCreateClientAllowed()` permit creating one; `where('role', '==',
 *     'client')` would hide them.
 *   - AccountantDashboard `appointments`: an appointment with no `department` is routed by its `type`,
 *     which one equality query cannot express.
 *   - Owner and Director: their analytics use every record.
 */
function source(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8');
}

describe('dashboard listeners stream only what they keep', () => {
  it("the accountant's inquiries listener asks Firestore for the accountant department only", () => {
    const accountant = source('src/components/dashboards/AccountantDashboard.tsx');
    expect(accountant).toMatch(
      /onSnapshot\(\s*query\(\s*collection\(db, 'inquiries'\),\s*where\('department', '==', 'accountant'\)\s*\)/,
    );
    expect(accountant).not.toMatch(/onSnapshot\(\s*collection\(db, 'inquiries'\)/);
  });

  it("the broker's client list asks Firestore for clients only", () => {
    const broker = source('src/components/dashboards/BrokerDashboard.tsx');
    expect(broker).toMatch(
      /onSnapshot\(\s*query\(\s*collection\(db, 'users'\),\s*where\('role', '==', 'client'\)\s*\)/,
    );
    expect(broker).not.toMatch(/onSnapshot\(\s*collection\(db, 'users'\)/);
  });

  it("the accountant's users listener is NOT narrowed (role-less client profiles are allowed)", () => {
    const accountant = source('src/components/dashboards/AccountantDashboard.tsx');
    expect(accountant).toMatch(/onSnapshot\(collection\(db, 'users'\)/);
    expect(source('firestore.rules')).toMatch(/!hasRoleField\(\) \|\| request\.resource\.data\.role == "client"/);
  });
});
