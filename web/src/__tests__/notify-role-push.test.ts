import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Push half of `POST /api/notify-role` (C30).
 *
 * Kept separate from `notify-role-route.test.ts` because that file's Firestore mock models only
 * what the *notification write* needs -- its `users/{uid}` document has no subcollections at all.
 * That matters more than tidiness: when the push was added, all 20 of those tests still passed
 * while `pushToUids` was throwing `collection is not a function` on every call and the per-user
 * try/catch was swallowing it. The suite was green and the feature was dead. These tests exist so
 * that cannot happen twice.
 *
 * The Android side reads `data.title` / `data.body` in `PhilviewMessagingService`. There is no
 * build-time link between the two repos, so these assertions are the link.
 */

const { tokensByUid, deleted, sendCalls, sendResult } = vi.hoisted(() => ({
  tokensByUid: {} as Record<string, Array<{ id: string; token: string }>>,
  deleted: [] as Array<{ uid: string; docId: string }>,
  sendCalls: [] as Array<Record<string, unknown>>,
  sendResult: { responses: [] as Array<{ success: boolean; error?: { code: string } }> },
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: vi.fn(async (token: string) => ({ uid: token })),
  })),
}));

vi.mock('firebase-admin/messaging', () => ({
  getMessaging: vi.fn(() => ({
    sendEachForMulticast: vi.fn(async (payload: Record<string, unknown>) => {
      sendCalls.push(payload);
      return sendResult;
    }),
  })),
}));

const users: Record<string, { role: string }> = {
  'caller-staff': { role: 'broker' },
  'client-1': { role: 'client' },
  'client-2': { role: 'client' },
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: (name: string) => {
      if (name === 'users') {
        return {
          doc: (uid: string) => ({
            get: async () => ({ exists: !!users[uid], data: () => users[uid] }),
            collection: (sub: string) => {
              if (sub !== 'fcmTokens') throw new Error(`Unexpected subcollection: ${sub}`);
              return {
                get: async () => {
                  const rows = tokensByUid[uid] ?? [];
                  return {
                    empty: rows.length === 0,
                    docs: rows.map((r) => ({ id: r.id, data: () => ({ token: r.token }) })),
                  };
                },
                doc: (docId: string) => ({
                  delete: async () => {
                    deleted.push({ uid, docId });
                  },
                }),
              };
            },
          }),
        };
      }
      if (name === 'notifications') return { doc: () => ({ id: 'notif' }) };
      throw new Error(`Unexpected collection: ${name}`);
    },
    batch: () => ({ set: () => {}, commit: async () => {} }),
  })),
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

import { POST } from '@/app/api/notify-role/route';

function notify(uids: string[], notification: Record<string, unknown>) {
  return POST(
    new Request('http://localhost/api/notify-role', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: 'Bearer caller-staff' },
      body: JSON.stringify({ uids, notification }),
    })
  );
}

const APPOINTMENT_CONFIRMED = {
  type: 'appointment',
  title: 'Appointment Update',
  message: 'Your appointment has been confirmed.',
  relatedId: 'appt-9',
};

beforeEach(() => {
  for (const key of Object.keys(tokensByUid)) delete tokensByUid[key];
  deleted.length = 0;
  sendCalls.length = 0;
  sendResult.responses = [];
});

describe('notify-role push', () => {
  it('sends to every token the target user has registered', async () => {
    tokensByUid['client-1'] = [
      { id: 'hash-a', token: 'token-a' },
      { id: 'hash-b', token: 'token-b' },
    ];
    sendResult.responses = [{ success: true }, { success: true }];

    const res = await notify(['client-1'], APPOINTMENT_CONFIRMED);

    expect(res.status).toBe(200);
    expect(sendCalls).toHaveLength(1);
    expect(sendCalls[0]!.tokens).toEqual(['token-a', 'token-b']);
  });

  // The field names are the cross-platform contract: PhilviewMessagingService reads
  // data["title"] and data["body"]. Renaming either silently stops every push from rendering.
  it('sends a DATA-ONLY payload carrying title and body', async () => {
    tokensByUid['client-1'] = [{ id: 'hash-a', token: 'token-a' }];
    sendResult.responses = [{ success: true }];

    await notify(['client-1'], APPOINTMENT_CONFIRMED);

    const payload = sendCalls[0]!;
    expect(payload.data).toEqual({
      title: 'Appointment Update',
      body: 'Your appointment has been confirmed.',
      type: 'appointment',
      relatedId: 'appt-9',
    });
    // A `notification` block would be drawn by the system only when backgrounded, and swallowed
    // in the foreground -- the exact inconsistency data-only avoids.
    expect(payload.notification).toBeUndefined();
  });

  it('prunes tokens FCM reports as permanently unregistered', async () => {
    tokensByUid['client-1'] = [
      { id: 'hash-live', token: 'token-live' },
      { id: 'hash-dead', token: 'token-dead' },
    ];
    sendResult.responses = [
      { success: true },
      { success: false, error: { code: 'messaging/registration-token-not-registered' } },
    ];

    await notify(['client-1'], APPOINTMENT_CONFIRMED);

    expect(deleted).toEqual([{ uid: 'client-1', docId: 'hash-dead' }]);
  });

  // Nothing else in the system removes tokens, so pruning too eagerly permanently unreaches a
  // device that was only briefly unavailable.
  it('keeps a token whose send failed for a transient reason', async () => {
    tokensByUid['client-1'] = [{ id: 'hash-a', token: 'token-a' }];
    sendResult.responses = [{ success: false, error: { code: 'messaging/internal-error' } }];

    await notify(['client-1'], APPOINTMENT_CONFIRMED);

    expect(deleted).toEqual([]);
  });

  it('sends nothing for a user with no registered devices', async () => {
    const res = await notify(['client-1'], APPOINTMENT_CONFIRMED);

    expect(res.status).toBe(200);
    expect(sendCalls).toEqual([]);
  });

  it('notifies the remaining users when one send throws', async () => {
    tokensByUid['client-1'] = [{ id: 'boom', token: 'token-boom' }];
    tokensByUid['client-2'] = [{ id: 'hash-c', token: 'token-c' }];
    let call = 0;
    sendResult.responses = [{ success: true }];
    const { getMessaging } = await import('firebase-admin/messaging');
    (getMessaging as unknown as { mockReturnValue: (v: unknown) => void }).mockReturnValue({
      sendEachForMulticast: async (payload: Record<string, unknown>) => {
        call += 1;
        if (call === 1) throw new Error('FCM unavailable');
        sendCalls.push(payload);
        return sendResult;
      },
    });

    const res = await notify(['client-1', 'client-2'], APPOINTMENT_CONFIRMED);

    expect(res.status).toBe(200);
    expect(sendCalls).toHaveLength(1);
    expect(sendCalls[0]!.tokens).toEqual(['token-c']);
  });

  // The Firestore document is the record; the push is only the interruption. A push failure must
  // never turn a successful notify into an error response.
  it('still returns ok when the push half fails entirely', async () => {
    tokensByUid['client-1'] = [{ id: 'hash-a', token: 'token-a' }];
    const { getMessaging } = await import('firebase-admin/messaging');
    (getMessaging as unknown as { mockReturnValue: (v: unknown) => void }).mockReturnValue({
      sendEachForMulticast: async () => {
        throw new Error('FCM down');
      },
    });

    const res = await notify(['client-1'], APPOINTMENT_CONFIRMED);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });
  });
});
