import { randomBytes, randomInt } from 'node:crypto';
import { applicationDefault, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { tempPasswordState, type TempPasswordRecord, type TempPasswordState, tempPasswordExpiresAt } from './tempPassword';

/**
 * Server half of temporary staff passwords (see `tempPassword.ts`). Admin SDK only.
 */

/**
 * 15 random bytes in base64url, wrapped so it ALWAYS satisfies the password policy's classes:
 * "Philview" gives the upper- and lower-case letter, the trailing digit the number, "!" the symbol.
 *
 * The digit is explicit because base64url does not promise one: 20 of its characters contain no
 * digit about 3 times in 100, and until 2026-10-09 such a password failed the product's own policy
 * (found as an intermittent CI failure in approve-pending-route.test.ts).
 */
export function newTemporaryPassword(): string {
  return `Philview${randomBytes(15).toString('base64url')}${randomInt(10)}!`;
}

function projectIdOf(app: App): string | null {
  return (
    app.options.projectId ??
    process.env.GOOGLE_CLOUD_PROJECT ??
    process.env.GCLOUD_PROJECT ??
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ??
    null
  );
}

/**
 * When this account's password was last set, in ms, or null if Auth could not be asked. The Admin
 * SDK's UserRecord drops `passwordUpdatedAt`, so this reads Identity Toolkit's `accounts:lookup`
 * (the same call `getUser` makes) with the server's own credentials.
 */
export async function lookupPasswordUpdatedAt(app: App, uid: string): Promise<number | null> {
  const projectId = projectIdOf(app);
  if (!projectId) return null;
  try {
    const credential = app.options.credential ?? applicationDefault();
    const { access_token: accessToken } = await credential.getAccessToken();
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ localId: [uid] }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { users?: Array<{ passwordUpdatedAt?: number | string }> };
    const value = Number(data.users?.[0]?.passwordUpdatedAt);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch (error) {
    console.warn('[temp-password] could not read passwordUpdatedAt', error);
    return null;
  }
}

/**
 * The `users/{uid}` fields that mark a freshly created account's password as temporary.
 * `tempPasswordSetAt` must be AT LEAST Auth's own `passwordUpdatedAt` for it, or the next check
 * would read the temporary password itself as "changed". When Auth cannot be asked, the creation
 * time rounded UP to the next second is used: Auth stamps the password in ms within that second.
 */
export async function temporaryPasswordFields(
  app: App,
  uid: string,
  creationTime: string | undefined,
): Promise<{ mustChangePassword: true; tempPasswordSetAt: number }> {
  const setAt = await lookupPasswordUpdatedAt(app, uid);
  if (setAt !== null) return { mustChangePassword: true, tempPasswordSetAt: setAt };
  const created = creationTime ? Date.parse(creationTime) : NaN;
  return {
    mustChangePassword: true,
    tempPasswordSetAt: Math.max(Date.now(), Number.isFinite(created) ? created + 1000 : 0),
  };
}

export interface TempPasswordStatus {
  required: boolean;
  expired?: boolean;
  expiresAt?: string;
  /**
   * Server-only, never sent to the client: Auth's `passwordUpdatedAt` (ms) when THIS call saw the
   * temporary password replaced and cleared the flag. Set at most once per change, since the flag is
   * gone afterwards; `/api/temp-password` carries the sign-in code only then.
   */
  passwordChangedAt?: number;
}

/**
 * The sign-in check behind `/api/temp-password`. Clears the flag once Auth reports a newer
 * password (whichever way it was set), and replaces an expired temporary password with an unknown
 * one -- revoking the session it was used for -- so it stops working.
 */
export async function checkTemporaryPassword(app: App, db: Firestore, uid: string, now: number): Promise<TempPasswordStatus> {
  const ref = db.collection('users').doc(uid);
  const record = (await ref.get()).data() as TempPasswordRecord | undefined;
  if (record?.mustChangePassword !== true) return { required: false };

  const passwordUpdatedAt = await lookupPasswordUpdatedAt(app, uid);
  const state: TempPasswordState = tempPasswordState(record, passwordUpdatedAt, now);

  if (state === 'none') return { required: false };
  if (state === 'changed') {
    await ref.update({
      mustChangePassword: FieldValue.delete(),
      tempPasswordSetAt: FieldValue.delete(),
      tempPasswordExpired: FieldValue.delete(),
      updatedAt: new Date(now).toISOString(),
    });
    return { required: false, ...(passwordUpdatedAt !== null ? { passwordChangedAt: passwordUpdatedAt } : {}) };
  }
  if (state === 'expired') {
    if (record.tempPasswordExpired !== true) {
      const auth = getAuth(app);
      await auth.updateUser(uid, { password: newTemporaryPassword() });
      await auth.revokeRefreshTokens(uid);
      // Move the mark with the replacement, so the replacement is not read as "changed".
      const replacedAt = (await lookupPasswordUpdatedAt(app, uid)) ?? now + 1000;
      await ref.update({ tempPasswordSetAt: replacedAt, tempPasswordExpired: true, updatedAt: new Date(now).toISOString() });
    }
    return { required: true, expired: true };
  }
  const setAt = typeof record.tempPasswordSetAt === 'number' ? record.tempPasswordSetAt : null;
  return { required: true, ...(setAt !== null ? { expiresAt: new Date(tempPasswordExpiresAt(setAt)).toISOString() } : {}) };
}
