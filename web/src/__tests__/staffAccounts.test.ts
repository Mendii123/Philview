import { describe, it, expect } from 'vitest';
import { canDeleteStaffAccount } from '@/lib/staffAccounts';
import type { UserRole } from '@/types/user';

describe('canDeleteStaffAccount', () => {
  it('allows owner to delete an archived director', () => {
    expect(canDeleteStaffAccount('owner', 'director', true)).toBe(true);
  });

  it('denies owner deleting an archived director-tier target that is not archived', () => {
    expect(canDeleteStaffAccount('owner', 'director', false)).toBe(false);
  });

  const ownerDeniedTargets: UserRole[] = ['owner', 'broker', 'accountant', 'marketing', 'client'];
  ownerDeniedTargets.forEach((targetRole) => {
    it(`denies owner deleting an archived ${targetRole} account`, () => {
      expect(canDeleteStaffAccount('owner', targetRole, true)).toBe(false);
    });
  });

  const directorAllowedTargets: UserRole[] = ['broker', 'accountant', 'marketing'];
  directorAllowedTargets.forEach((targetRole) => {
    it(`allows director to delete an archived ${targetRole} account`, () => {
      expect(canDeleteStaffAccount('director', targetRole, true)).toBe(true);
    });

    it(`denies director deleting a non-archived ${targetRole} account`, () => {
      expect(canDeleteStaffAccount('director', targetRole, false)).toBe(false);
    });
  });

  const directorDeniedTargets: UserRole[] = ['owner', 'director', 'client'];
  directorDeniedTargets.forEach((targetRole) => {
    it(`denies director deleting an archived ${targetRole} account`, () => {
      expect(canDeleteStaffAccount('director', targetRole, true)).toBe(false);
    });
  });

  const nonManagerCallers: UserRole[] = ['broker', 'accountant', 'marketing', 'client'];
  nonManagerCallers.forEach((callerRole) => {
    it(`denies ${callerRole} from deleting any archived account`, () => {
      expect(canDeleteStaffAccount(callerRole, 'broker', true)).toBe(false);
      expect(canDeleteStaffAccount(callerRole, 'director', true)).toBe(false);
    });
  });
});
