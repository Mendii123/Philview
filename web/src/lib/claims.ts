import { auth } from './firebaseClient';

async function postSyncClaims(idToken: string, targetUid?: string): Promise<void> {
  await fetch('/api/sync-claims', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(targetUid ? { idToken, targetUid } : { idToken }),
  });
}

export async function syncOwnClaims(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const idToken = await user.getIdToken();
  await postSyncClaims(idToken);
  await user.getIdToken(true);
}

export async function syncClaimsFor(targetUid: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const idToken = await user.getIdToken();
  await postSyncClaims(idToken, targetUid);
}
