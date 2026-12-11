import type { App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { Resend } from 'resend';
import { ACCOUNT_TEXT_MAX_LENGTH } from './accountFieldLimits';
import { getEmailRoutingConfig } from './cloudflareEmailRouting';
import type { StaffCredentials } from './staffAccounts';
import { type MailForwardState, isForwardableStaffAddress, validateForwardTo } from './staffMailForward';
import { provisionStaffMailForward } from './staffMailServer';
import { savePersonalInbox } from './staffInbox';
import { personNameProblem } from './personName';
import { buildRoleClaims } from './staffSecondFactor';
import { SECOND_FACTOR_FROM } from './staffSecondFactorServer';
import { type CredentialsMail, buildStaffWelcomeEmail, credentialsMailResult, staffWelcomeRecipient } from './staffWelcomeEmail';
import { newTemporaryPassword, temporaryPasswordFields } from './tempPasswordServer';

/**
 * Creating a staff account on the server (Admin SDK). The one path every staff account takes since
 * 2026-10-01: a Director's request approved by the Owner (`/api/approve-pending`) and the Owner's
 * own New Director form (`/api/staff-accounts`). Nobody types a password: the server generates a
 * temporary one, and the account must replace it at first sign-in (`tempPassword.ts`).
 *
 * The password reaches the new staff member twice: in the result, which the route hands to the
 * Owner ONCE (shown in a dialog, stored nowhere), and by email to their own inbox, best-effort.
 */

/**
 * `owner` is used ONLY by `scripts/create-owner.js`, run by hand outside the app: no route creates
 * an Owner, so nobody signed in to Philview can mint one.
 */
export type StaffAccountRole = 'owner' | 'director' | 'broker' | 'accountant' | 'marketing';

export type StaffAccountInput = { name: string; email: string; role: StaffAccountRole; forwardTo: string | null };

export type StaffAccountValidation =
  | { ok: true; input: StaffAccountInput }
  | { ok: false; error: string };

/**
 * QA #7: the same cap the forms set with maxLength, so a name or email the form accepts is never
 * refused here. QA #4: deliberately NO @philview.org check -- a request submitted before that
 * change, still sitting in pendingApprovals with its original domain, must still approve.
 * Checked BEFORE the Auth user exists, so a bad value refuses cleanly instead of leaving an account.
 */
export function validateStaffAccountInput(
  raw: { name?: unknown; email?: unknown; forwardTo?: unknown },
  role: StaffAccountRole,
): StaffAccountValidation {
  const email = typeof raw.email === 'string' ? raw.email.trim() : '';
  if (!email || email.length > ACCOUNT_TEXT_MAX_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Invalid staff email' };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 2 || name.length > ACCOUNT_TEXT_MAX_LENGTH || personNameProblem(name)) {
    return { ok: false, error: 'Invalid staff name' };
  }
  // Absent is fine (requests from before forwarding existed).
  let forwardTo: string | null = null;
  if (raw.forwardTo !== undefined && raw.forwardTo !== null && raw.forwardTo !== '') {
    const checked = validateForwardTo(String(raw.forwardTo));
    if (!checked.ok) return { ok: false, error: 'Invalid forwarding email' };
    forwardTo = checked.email;
  }
  return { ok: true, input: { name, email, role, forwardTo } };
}

export interface CreatedStaffAccount {
  uid: string;
  staffCredentials: StaffCredentials;
  /** How the work address's forwarding ended up; null when none was asked for. */
  mailForward: MailForwardState | null;
  /** Whether the sign-in details were emailed; null when no mail key is configured. */
  credentialsMail: CredentialsMail | null;
}

export async function createStaffAccount(
  app: App,
  db: Firestore,
  input: StaffAccountInput,
  now: string,
  logTag: string,
): Promise<CreatedStaffAccount> {
  const tempPassword = newTemporaryPassword();
  const auth = getAuth(app);
  const userRecord = await auth.createUser({ email: input.email, displayName: input.name, password: tempPassword });
  const temporary = await temporaryPasswordFields(app, userRecord.uid, userRecord.metadata?.creationTime);
  await db.doc(`users/${userRecord.uid}`).set({
    name: input.name,
    email: input.email,
    role: input.role,
    archived: false,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    restoredAt: null,
    ...temporary,
  });
  await auth.setCustomUserClaims(userRecord.uid, buildRoleClaims({}, input.role, input.email));

  // Returned ONCE to the route, which hands it to the Owner. Written nowhere: not a document, not a
  // notification, not a log.
  const staffCredentials: StaffCredentials = { email: input.email, temporaryPassword: tempPassword };

  // Keep the personal inbox whatever happens to forwarding below, so sign-in codes and reset links
  // reach it (mock defense 2026-10-21: a failed forwarding sent them to @philview.org, where they bounced).
  if (input.forwardTo) {
    await savePersonalInbox(db, userRecord.uid, input.forwardTo, now).catch((inboxError: unknown) => {
      console.warn(`[${logTag}] saving the personal inbox failed`, inboxError);
    });
  }

  // Make the @philview.org address real (forward to the personal inbox). Best-effort: the account
  // exists either way, and the list offers "Set up forwarding" if this failed.
  let mailForward: MailForwardState | null = null;
  if (input.forwardTo && isForwardableStaffAddress(input.email)) {
    const routing = getEmailRoutingConfig();
    if (!routing) {
      mailForward = 'not-configured';
    } else {
      mailForward = await provisionStaffMailForward(db, routing, { uid: userRecord.uid, address: input.email, forwardTo: input.forwardTo, now })
        .then((status) => status.state)
        .catch((mailError: unknown) => {
          console.warn(`[${logTag}] staff mail forwarding failed`, mailError);
          return 'not-set-up' as const;
        });
    }
  }

  // Email the sign-in details to the person's OWN inbox (Bench, 2026-10-01): their new work address
  // receives nothing until they confirm its forwarding. Best-effort -- the Owner is still shown the
  // password once, and is told whether this went out.
  let credentialsMail: CredentialsMail | null = null;
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const welcomeTo = staffWelcomeRecipient(input.email, input.forwardTo);
    const message = buildStaffWelcomeEmail({
      name: input.name,
      role: input.role,
      email: input.email,
      temporaryPassword: tempPassword,
      forwarded: mailForward === 'active' || mailForward === 'awaiting-confirmation',
    });
    const sendError = await new Resend(resendKey).emails
      .send({ from: SECOND_FACTOR_FROM, to: welcomeTo, ...message })
      .then((sent) => sent.error ?? null, (thrown: unknown) => thrown ?? new Error('send failed'));
    if (sendError) console.warn(`[${logTag}] staff welcome email failed`, sendError);
    credentialsMail = credentialsMailResult(welcomeTo, sendError !== null);
  }

  return { uid: userRecord.uid, staffCredentials, mailForward, credentialsMail };
}
