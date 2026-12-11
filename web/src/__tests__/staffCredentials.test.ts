import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatStaffCredentials, readStaffCredentials } from '@/lib/staffAccounts';

/**
 * QA #4 review. A Director-requested staff account gets a server-generated password on approval.
 * Nobody ever saw it: the route returned only `{ ok, resultId }`, the Owner's toast said "Request
 * approved.", the welcome email does not send in production, and since QA #4 the address is always
 * `<name>@philview.org`, which has no mailbox for "Forgot password?" to reach. The approved account
 * could not be signed in to.
 *
 * The approving Owner is now the delivery path: the route returns the credentials once and the
 * Owner's dashboard shows them in a dialog. There is no DOM in this suite, so the wiring is pinned
 * as source text; `approve-pending-route.test.ts` executes the route against the emulator.
 */
const read = (...parts: string[]) => readFileSync(join(process.cwd(), 'src', ...parts), 'utf8');
const code = (source: string) => source.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '');

describe('readStaffCredentials', () => {
  it('reads the pair an approved staff_account returns', () => {
    expect(readStaffCredentials({ email: 'juan@philview.org', temporaryPassword: 'PhilviewAbc123!' })).toEqual({
      email: 'juan@philview.org',
      temporaryPassword: 'PhilviewAbc123!',
    });
  });

  it('is null for every response that carries none, and for a malformed one', () => {
    for (const value of [undefined, null, 'x', 42, {}, { email: 'a@philview.org' }, { temporaryPassword: 'x' }]) {
      expect(readStaffCredentials(value), JSON.stringify(value)).toBeNull();
    }
    expect(readStaffCredentials({ email: '  ', temporaryPassword: 'x' })).toBeNull();
    expect(readStaffCredentials({ email: 'a@philview.org', temporaryPassword: '' })).toBeNull();
    expect(readStaffCredentials({ email: 'a@philview.org', temporaryPassword: 12345678 })).toBeNull();
  });

  it('drops anything else the response object carries', () => {
    expect(
      Object.keys(readStaffCredentials({ email: 'a@philview.org', temporaryPassword: 'x', role: 'owner' }) ?? {})
    ).toEqual(['email', 'temporaryPassword']);
  });

  it('formats both lines for the Owner to pass on', () => {
    expect(formatStaffCredentials({ email: 'juan@philview.org', temporaryPassword: 'PhilviewAbc123!' })).toBe(
      'Email: juan@philview.org\nTemporary password: PhilviewAbc123!'
    );
  });
});

// Since 2026-10-01 the account is created by src/lib/staffAccountServer.ts, shared by
// /api/approve-pending and the Owner's /api/staff-accounts. Both hand its result straight back.
describe('/api/approve-pending hands the password to the approver and stores it nowhere', () => {
  const route = read('app', 'api', 'approve-pending', 'route.ts');
  const server = read('lib', 'staffAccountServer.ts');
  const staffBranch = route.slice(
    route.indexOf("} else if (pending.type === 'staff_account') {"),
    route.indexOf("await pendingRef.update({ status: 'approved'")
  );

  it('finds the staff_account branch and the helper that creates the account (control)', () => {
    expect(staffBranch).toContain('await createStaffAccount(app, db, checked.input, now');
    expect(server).toContain('createUser({');
    expect(server).toContain('const tempPassword = newTemporaryPassword();');
  });

  it('sets the credentials in the staff_account branch only, from the password it just created', () => {
    expect(server).toContain('const staffCredentials: StaffCredentials = { email: input.email, temporaryPassword: tempPassword };');
    expect(staffBranch).toContain('staffCredentials = created.staffCredentials;');
    expect(route.match(/staffCredentials = /g)).toHaveLength(1);
    // Declared null outside the branches, so every other approval returns none.
    expect(route).toContain('let staffCredentials: StaffCredentials | null = null;');
  });

  it('returns them in the approval response, and only when there are any', () => {
    // Staff mail forwarding added `mailForward` beside it, and the emailed copy `credentialsMail`
    // (an outcome and a MASKED inbox, never the password); the credentials rule is unchanged.
    expect(route).toContain(
      'return NextResponse.json({ ok: true, resultId, ...(staffCredentials ? { staffCredentials } : {}), ...(mailForward ? { mailForward } : {}), ...(credentialsMail ? { credentialsMail } : {}) });'
    );
  });

  it('writes the password to no document and no log', () => {
    // The only places the password may appear: its creation, the Auth user, the credentials
    // returned to the Owner, and the (best-effort) email body.
    // The variable itself, in code: not the import of tempPasswordServer, not comments.
    const uses = server.split('\n').filter((line) => /\btempPassword\b(?!\.ts)/.test(line) && !/^\s*(\*|\/\/)/.test(line));
    expect(uses).toHaveLength(4);
    for (const line of uses) {
      expect(line, line.trim().slice(0, 80)).not.toMatch(/\.(set|update|add)\(/);
      expect(line, line.trim().slice(0, 80)).not.toMatch(/console\.\w+\([^)]*tempPassword/);
    }
    expect(uses.filter((line) => line.includes('temporaryPassword: tempPassword,'))).toHaveLength(1);
    // staffCredentials itself is only assigned and returned -- never persisted or logged.
    const ownerRoute = read('app', 'api', 'staff-accounts', 'route.ts');
    for (const source of [route, server, ownerRoute]) {
      for (const line of source.split('\n').filter((l) => l.includes('staffCredentials'))) {
        expect(line).not.toMatch(/\.(set|update|add)\(|console\./);
      }
    }
  });

  it('the New Director (Owner) and New Staff (Director) route binds each action to its caller and returns the credentials', () => {
    const ownerRoute = read('app', 'api', 'staff-accounts', 'route.ts');
    expect(ownerRoute).toContain('"create-director": { caller: "owner", roles: ["director"] },');
    expect(ownerRoute).toContain('"create-staff": { caller: "director", roles: ["broker", "accountant", "marketing"] },');
    expect(ownerRoute).toMatch(/caller\?\.role !== action\.caller\)[\s\S]{0,120}status: 403/);
    expect(ownerRoute).toContain('staffCredentials: created.staffCredentials,');
    // Behaviour (who may create which role) is executed in staffAccountsRoute.test.ts.
  });

  it('is still an owner-only approval, so only an Owner can ever receive a password', () => {
    // One gate before any branch (src/lib/approvalScope.ts `canDecidePendingApproval`): a staff account
    // request is the Owner's alone -- the accountant may carry out only its own activity types.
    expect(route).toMatch(/if \(!canDecidePendingApproval\([\s\S]{0,200}status: 403/);
  });
});

describe("the Owner's dashboard shows the credentials once", () => {
  const owner = code(read('components', 'dashboards', 'CompanyOwnerDashboard.tsx'));
  // The dialog itself is shared with the Director's New Staff form since 2026-10-18.
  const dialog = code(read('components', 'StaffCredentialsDialog.tsx'));

  it('reads them from the approval response and opens the dialog', () => {
    expect(owner).toContain('readStaffCredentials(data.staffCredentials)');
    expect(owner).toContain('if (credentials) setStaffCredentials(credentials);');
    expect(owner).toContain('credentials={staffCredentials}');
    expect(dialog).toContain('<AlertDialog open={credentials !== null}>');
    expect(dialog).toContain('{credentials.email}');
    expect(dialog).toContain('{credentials.temporaryPassword}');
  });

  it('closes only on its button: an outside click or Escape must not lose the password', () => {
    // AlertDialog (unlike Dialog) ignores outside clicks; Escape is swallowed explicitly.
    expect(dialog).toContain('<AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>');
    expect(dialog).toContain('<AlertDialogAction onClick={onClose}>');
    // The Approvals page and the Directors page each render it; only its button closes it.
    expect(owner.match(/setStaffCredentials\(null\)/g)).toHaveLength(2);
    expect(owner.match(/onClose=\{\(\) => setStaffCredentials\(null\)\}/g)).toHaveLength(2);
  });

  it('tells the Owner the truth about delivery', () => {
    // The sentence comes from the approval's own outcome (staffWelcomeEmail.test.ts pins its three
    // forms), so the dialog cannot claim an email that was not sent, or deny one that was.
    expect(dialog).toContain('<AlertDialogDescription>{describeCredentialsDelivery(credentialsMail)}</AlertDialogDescription>');
    expect(owner).toContain('credentialsMail={credentialsMail}');
    expect(owner).toContain('setCredentialsMail(credentials ? readCredentialsMail(data.credentialsMail) : null);');
  });

  it('keeps the password out of storage and logs on the client too', () => {
    expect(owner).not.toMatch(/localStorage|sessionStorage/);
    for (const line of owner.split('\n').filter((l) => /staffCredentials|credentials\b/.test(l))) {
      expect(line).not.toMatch(/console\./);
    }
  });
});

describe("the Director's New Staff form says where the sign-in details go", () => {
  const director = code(read('components', 'dashboards', 'DirectorDashboard.tsx'));

  it('says the password is shown to the Director once and emailed to the personal inbox', () => {
    expect(director).toMatch(/shown to you once and emailed\s+to the personal email above/);
    expect(director).toContain('credentials={staffCredentials}');
    // Never to the work address: it receives nothing until its forwarding is confirmed.
    expect(director).not.toMatch(/it is not emailed/);
  });
});
