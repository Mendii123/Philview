import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCOUNT_TEXT_MAX_LENGTH } from '@/lib/accountFieldLimits';
import {
  STAFF_EMAIL_DOMAIN,
  STAFF_EMAIL_LOCAL_PART_INPUT_MAX,
  STAFF_EMAIL_SUFFIX,
  buildStaffEmail,
} from '@/lib/staffEmail';

/**
 * QA #4 (Bench, 2026-10-01): staff accounts are created as `<local>@philview.org`. The creator types
 * only the local part; this builds and validates the address.
 */
const src = (...path: string[]) => readFileSync(join(process.cwd(), 'src', ...path), 'utf8');

const emailOf = (input: string) => {
  const result = buildStaffEmail(input);
  return result.ok ? result.email : null;
};

describe('the staff domain', () => {
  it('is philview.org -- the project domain, not the old .com placeholder', () => {
    expect(STAFF_EMAIL_DOMAIN).toBe('philview.org');
    expect(STAFF_EMAIL_SUFFIX).toBe('@philview.org');
  });
});

describe('buildStaffEmail', () => {
  it('appends the domain', () => {
    expect(emailOf('maria.santos')).toBe('maria.santos@philview.org');
  });

  it('trims and lowercases', () => {
    expect(emailOf('  Maria.Santos ')).toBe('maria.santos@philview.org');
  });

  it('accepts digits, dots, hyphens, underscores and plus signs inside', () => {
    expect(emailOf('j_dela-cruz+broker2')).toBe('j_dela-cruz+broker2@philview.org');
  });

  it('takes a pasted full staff address as its local part, in any case', () => {
    expect(emailOf('juan@PhilView.org')).toBe('juan@philview.org');
  });

  it('rejects an empty local part, including a bare pasted suffix', () => {
    expect(buildStaffEmail('   ').ok).toBe(false);
    expect(buildStaffEmail('@philview.org').ok).toBe(false);
  });

  it('rejects any other @ -- a different domain cannot be typed in', () => {
    const result = buildStaffEmail('juan@gmail.com');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/only the part before the @/);
    expect(buildStaffEmail('juan@philview.org.ph').ok).toBe(false);
  });

  it('rejects whitespace and characters outside the allowed set', () => {
    for (const bad of ['juan dela', 'juan,cruz', 'juán', 'juan!', 'juan"', 'ju<an>']) {
      expect(buildStaffEmail(bad).ok, bad).toBe(false);
    }
  });

  it('rejects a leading or trailing separator and a double dot', () => {
    for (const bad of ['.juan', 'juan.', '-juan', 'juan_', 'jua..n']) {
      expect(buildStaffEmail(bad).ok, bad).toBe(false);
    }
    expect(emailOf('j')).toBe('j@philview.org');
  });

  it('caps the local part, and the whole address stays within the QA #7 account-field cap', () => {
    expect(STAFF_EMAIL_LOCAL_PART_INPUT_MAX).toBeLessThanOrEqual(64);
    expect(STAFF_EMAIL_LOCAL_PART_INPUT_MAX + STAFF_EMAIL_SUFFIX.length).toBeLessThanOrEqual(ACCOUNT_TEXT_MAX_LENGTH);
    const longest = 'a'.repeat(STAFF_EMAIL_LOCAL_PART_INPUT_MAX);
    expect(emailOf(longest)).toBe(`${longest}@philview.org`);
    expect(emailOf(`${longest}a`)).toBeNull();
  });
});

describe('both staff-creation forms use it', () => {
  const owner = src('components', 'dashboards', 'CompanyOwnerDashboard.tsx');
  const director = src('components', 'dashboards', 'DirectorDashboard.tsx');
  const field = src('components', 'StaffEmailInput.tsx');

  it('the Owner builds the new director address through buildStaffEmail, in a StaffEmailInput', () => {
    expect(owner).toMatch(/buildStaffEmail\(directorForm\.email\)/);
    expect(owner).toMatch(/<StaffEmailInput[\s\S]{0,120}value=\{directorForm\.email\}/);
    expect(owner).not.toMatch(/philview\.com/);
  });

  it('the Director builds the requested staff address through buildStaffEmail, in a StaffEmailInput', () => {
    expect(director).toMatch(/buildStaffEmail\(staffForm\.email\)/);
    expect(director).toMatch(/<StaffEmailInput[\s\S]{0,120}value=\{staffForm\.email\}/);
    // Sent straight to /api/staff-accounts since 2026-10-18 (no pending approval).
    expect(director).toMatch(/action: 'create-staff', name, email, role,/);
    expect(director).not.toMatch(/philview\.com/);
  });

  it('the field shows the suffix as its description and caps what can be typed', () => {
    expect(field).toMatch(/maxLength=\{STAFF_EMAIL_LOCAL_PART_INPUT_MAX\}/);
    expect(field).toMatch(/aria-describedby=\{suffixId\}/);
    expect(field).toMatch(/\{STAFF_EMAIL_SUFFIX\}/);
  });
});

describe('/api/approve-pending does not enforce the domain', () => {
  const route = src('app', 'api', 'approve-pending', 'route.ts');
  // The validation the route calls (2026-10-01).
  const server = src('lib', 'staffAccountServer.ts');

  it('a pending request made before QA #4, on another domain, must still approve', () => {
    for (const source of [route, server]) {
      expect(source).not.toMatch(/from '@\/lib\/staffEmail'|from '\.\/staffEmail'|STAFF_EMAIL_|buildStaffEmail|endsWith\(/);
    }
    expect(server).toMatch(/deliberately NO @philview\.org check/);
    // The generic well-formedness check is still there, and the route turns it into a 400.
    expect(server).toMatch(/return \{ ok: false, error: 'Invalid staff email' \}/);
    expect(route).toMatch(/if \(!checked\.ok\) throw new ApprovalValidationError\(checked\.error\)/);
  });
});
