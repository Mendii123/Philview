import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCOUNT_TEXT_MAX_LENGTH, middleInitialInput } from '@/lib/accountFieldLimits';

/**
 * QA #7: one cap on account name/email fields, and the form and the server agree on it.
 *
 * The forms and the route are read as source TEXT, the `clientActionLists.test.ts` arrangement:
 * the components pull in the Firebase client and the route pulls in `firebase-admin`, neither of
 * which belongs in a unit test, and there is no DOM here to render an input into anyway.
 */
const src = (...path: string[]) => readFileSync(join(process.cwd(), 'src', ...path), 'utf8');

/** The `<Input ... />` tag whose `value` is bound to `expr`, or null when there is not exactly one. */
const inputTagFor = (source: string, expr: string): string | null => {
  const needle = `value={${expr}}`;
  const at = source.indexOf(needle);
  if (at < 0 || source.indexOf(needle, at + 1) >= 0) return null;
  const open = source.lastIndexOf('<Input', at);
  const close = source.indexOf('/>', at);
  return open < 0 || close < 0 ? null : source.slice(open, close + 2);
};

const CAPPED = /maxLength=\{[^}]*ACCOUNT_TEXT_MAX_LENGTH/;

describe('ACCOUNT_TEXT_MAX_LENGTH', () => {
  it('is 128 -- Android pins the same literal, so a change here is a change there', () => {
    expect(ACCOUNT_TEXT_MAX_LENGTH).toBe(128);
  });
});

describe('every account name/email input carries the cap', () => {
  it('control: the check finds a capped tag and rejects an uncapped one', () => {
    const capped = '<Input\n  value={form.name}\n  maxLength={ACCOUNT_TEXT_MAX_LENGTH}\n/>';
    const uncapped = '<Input\n  value={form.name}\n  placeholder="Name"\n/>';
    expect(CAPPED.test(inputTagFor(capped, 'form.name') ?? '')).toBe(true);
    expect(CAPPED.test(inputTagFor(uncapped, 'form.name') ?? '')).toBe(false);
  });

  const FIELDS: Array<[file: string[], expr: string]> = [
    [['components', 'dashboards', 'CompanyOwnerDashboard.tsx'], 'directorForm.name'],
    [['components', 'dashboards', 'DirectorDashboard.tsx'], 'staffForm.name'],
    [['components', 'dashboards', 'AccountantDashboard.tsx'], 'newClientData.name'],
    [['components', 'dashboards', 'AccountantDashboard.tsx'], 'newClientData.email'],
    [['components', 'AuthPage.tsx'], 'email'],
    [['components', 'AuthPage.tsx'], 'firstName'],
    [['components', 'AuthPage.tsx'], 'lastName'],
    [['components', 'ProfileSettingsPage.tsx'], 'displayName'],
  ];

  for (const [file, expr] of FIELDS) {
    it(`${file[file.length - 1]}: the ${expr} input`, () => {
      const tag = inputTagFor(src(...file), expr);
      expect(tag).not.toBeNull();
      expect(tag).toMatch(CAPPED);
    });
  }

  it('the two staff email fields are capped through StaffEmailInput (QA #4), within this cap', () => {
    // directorForm.email / staffForm.email now hold only the part before @philview.org, so their
    // cap is the local-part limit derived from ACCOUNT_TEXT_MAX_LENGTH (staffEmail.test.ts).
    const field = src('components', 'StaffEmailInput.tsx');
    expect(field).toMatch(/maxLength=\{STAFF_EMAIL_LOCAL_PART_INPUT_MAX\}/);
    expect(src('lib', 'staffEmail.ts')).toMatch(/ACCOUNT_TEXT_MAX_LENGTH - STAFF_EMAIL_SUFFIX\.length/);
  });

  it('the middle initial takes one letter (team QA 2026-10-27; was 2, which let "D." save as "D..")', () => {
    expect(inputTagFor(src('components', 'AuthPage.tsx'), 'middleInitial')).toMatch(/maxLength=\{1\}/);
  });

  it('the profile name no longer stops at 80, below what sign-up allows', () => {
    expect(src('components', 'ProfileSettingsPage.tsx')).not.toMatch(/maxLength=\{80\}/);
  });
});

// Since 2026-10-01 the check lives in src/lib/staffAccountServer.ts, shared by /api/approve-pending
// and the Owner's /api/staff-accounts.
describe('/api/approve-pending enforces the same cap on a staff account', () => {
  const route = src('app', 'api', 'approve-pending', 'route.ts');
  const server = src('lib', 'staffAccountServer.ts');

  it('validates through the shared helper', () => {
    expect(route).toMatch(/validateStaffAccountInput\(staff, /);
  });

  it('imports the shared constant rather than restating a number', () => {
    expect(server).toMatch(/import \{ ACCOUNT_TEXT_MAX_LENGTH \} from '\.\/accountFieldLimits'/);
  });

  it('checks both the staff name and the staff email against it', () => {
    expect(server).toMatch(/name\.length > ACCOUNT_TEXT_MAX_LENGTH/);
    expect(server).toMatch(/email\.length > ACCOUNT_TEXT_MAX_LENGTH/);
  });

  it('no longer carries the old cap of 100 that refused names the form accepted', () => {
    expect(route).not.toMatch(/length > 100\b/);
    expect(server).not.toMatch(/length > 100\b/);
  });
});

describe('sign-up Middle Initial and password rules (team QA 2026-10-27)', () => {
  it('takes one letter, upper case, like Android\'s capMiddleInitial', () => {
    expect(middleInitialInput('a')).toBe('A');
    expect(middleInitialInput('d.')).toBe('D');
    expect(middleInitialInput('DE')).toBe('D');
    expect(middleInitialInput('. ')).toBe('');
    expect(middleInitialInput('ñ')).toBe('Ñ');
  });

  it('AuthPage wires it and shows the password rules before anything is typed', () => {
    const auth = readFileSync(join(process.cwd(), 'src/components/AuthPage.tsx'), 'utf8');
    expect(auth).toContain('setMiddleInitial(middleInitialInput(e.target.value))');
    expect(auth).toContain('<PasswordRequirements password={password} showWhenEmpty />');
  });
});
