import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCOUNTANT_ACTIVITY_TYPES, approvalTypesFor, canDecidePendingApproval } from '@/lib/approvalScope';

const read = (...parts: string[]) => readFileSync(join(process.cwd(), 'src', ...parts), 'utf8');

/**
 * Bench, 2026-10-21: no staff activity waits for the Owner. The accountant's save carries out its
 * own record; the Owner and the Director only view it. Only an older staff account request is
 * still the Owner's to decide. (2026-10-20 before that: the Owner alone approved.)
 */
describe('who decides a pendingApprovals record', () => {
  const accountant = { uid: 'acc-1', role: 'accountant' };
  const own = (type: string) => ({ type, submittedBy: 'acc-1' });

  it('the accountant carries out its own transaction, schedule and listing', () => {
    for (const type of ACCOUNTANT_ACTIVITY_TYPES) {
      expect(canDecidePendingApproval(accountant, own(type), 'approve')).toBe(true);
    }
  });

  it('the accountant never rejects, never acts on another account, never on a staff account', () => {
    expect(canDecidePendingApproval(accountant, own('financial_transaction'), 'reject')).toBe(false);
    expect(canDecidePendingApproval(accountant, { type: 'financial_transaction', submittedBy: 'acc-2' }, 'approve')).toBe(false);
    expect(canDecidePendingApproval(accountant, own('staff_account'), 'approve')).toBe(false);
  });

  it('the Owner decides only a staff account request; nobody else decides anything', () => {
    const owner = { uid: 'own-1', role: 'owner' };
    expect(canDecidePendingApproval(owner, { type: 'staff_account', submittedBy: 'dir-1' }, 'approve')).toBe(true);
    expect(canDecidePendingApproval(owner, { type: 'staff_account', submittedBy: 'dir-1' }, 'reject')).toBe(true);
    for (const type of ACCOUNTANT_ACTIVITY_TYPES) {
      expect(canDecidePendingApproval(owner, { type, submittedBy: 'acc-1' }, 'approve')).toBe(false);
    }
    for (const role of ['director', 'broker', 'marketing', 'client', '']) {
      expect(canDecidePendingApproval({ uid: 'x', role }, { type: 'financial_transaction', submittedBy: 'x' }, 'approve')).toBe(false);
    }
  });
});

describe('what each role is badged for and shown', () => {
  it('only the Owner has a badge, for staff account requests', () => {
    expect(approvalTypesFor('owner')).toEqual(['staff_account']);
    for (const role of ['director', 'broker', 'accountant', 'marketing', 'client', undefined]) {
      expect(approvalTypesFor(role)).toEqual([]);
    }
  });

  it('the Owner and the Director read the activity through one view-only component', () => {
    const director = read('components', 'dashboards', 'DirectorDashboard.tsx');
    expect(director).toContain("where('type', 'in', [...ACCOUNTANT_ACTIVITY_TYPES])");
    expect(director).toContain('<AccountantActivityLog');
    expect(director).not.toContain("fetch('/api/approve-pending'");
    const owner = read('components', 'dashboards', 'CompanyOwnerDashboard.tsx');
    expect(owner).toContain('<AccountantActivityLog');
    const nav = read('components', 'Navigation.tsx');
    expect(nav).toContain('const types = approvalTypesFor(approvalRole);');
  });

  it("the accountant's saves carry their record out and ask nobody to approve", () => {
    const accountant = read('components', 'dashboards', 'AccountantDashboard.tsx');
    // Three saves, the unlink/transfer change (team QA 2026-10-26), the reservation cancellation
    // (team QA 2026-10-27, batch 5), the transaction void (batch 6, QF-11), plus "Finish saving" for a
    // record whose save did not complete.
    expect(accountant.match(/= await carryOutOwnSubmission\(/g)).toHaveLength(7);
    expect(accountant).not.toMatch(/Pending Approval'/);
    expect(accountant).not.toContain("createNotificationsForRole(['owner']");
  });
});
