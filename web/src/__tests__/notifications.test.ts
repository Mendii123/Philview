import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Hoist stable mock refs so vi.mock factories can close over them ──────────
const {
  mockAddDoc,
  mockUpdateDoc,
  mockGetDocs,
  mockBatchUpdate,
  mockBatchDelete,
  mockBatchCommit,
} = vi.hoisted(() => ({
  mockAddDoc: vi.fn(),
  mockUpdateDoc: vi.fn(),
  mockGetDocs: vi.fn(),
  mockBatchUpdate: vi.fn(),
  mockBatchDelete: vi.fn(),
  mockBatchCommit: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  addDoc: mockAddDoc,
  collection: vi.fn(() => 'col-ref'),
  doc: vi.fn(() => 'doc-ref'),
  getDocs: mockGetDocs,
  query: vi.fn(() => 'query-ref'),
  updateDoc: mockUpdateDoc,
  where: vi.fn(),
  writeBatch: vi.fn(() => ({
    update: mockBatchUpdate,
    delete: mockBatchDelete,
    commit: mockBatchCommit,
  })),
  serverTimestamp: vi.fn(() => 'SERVER_TS'),
}));

vi.mock('@/lib/firebaseClient', () => ({
  db: {},
  auth: {
    currentUser: {
      getIdToken: vi.fn().mockResolvedValue('mock-id-token'),
    },
  },
}));

import {
  createNotification,
  createNotificationsForRole,
  createNotificationsForUids,
  markNotificationRead,
  markAllNotificationsRead,
  clearAllNotifications,
} from '@/lib/notifications';

beforeEach(() => {
  vi.clearAllMocks();
  mockBatchCommit.mockResolvedValue(undefined);
});

// ─────────────────────────────────────────────────────────────────────────────
describe('createNotification', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // B40: this must never write to Firestore directly from the browser again. A direct addDoc
  // forced the rule open to `allow create: if isSignedIn()`, which let any signed-in user forge
  // a notification into another user's inbox.
  it('goes through /api/notify-role and never writes to Firestore directly', async () => {
    await createNotification({
      uid: 'user-1',
      type: 'appointment',
      title: 'New Appointment',
      message: 'A broker has confirmed your appointment.',
    });

    expect(mockAddDoc).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/notify-role');
    expect(opts.method).toBe('POST');
    expect((opts.headers as Record<string, string>)['Authorization']).toBe('Bearer mock-id-token');
    const payload = JSON.parse(opts.body as string) as {
      uids: string[];
      notification: { type: string; title: string; relatedId?: string };
    };
    expect(payload.uids).toEqual(['user-1']);
    expect(payload.notification.type).toBe('appointment');
    expect(payload.notification.title).toBe('New Appointment');
    // `read` and `createdAt` are now stamped by the route using the Admin SDK, so the client
    // no longer sends them - and can no longer forge them.
    expect(payload.notification).not.toHaveProperty('read');
    expect(payload.notification).not.toHaveProperty('createdAt');
    expect(payload.notification).not.toHaveProperty('uid');
  });

  it('includes optional relatedId when provided', async () => {
    await createNotification({
      uid: 'user-1',
      type: 'financial',
      title: 'Account Updated',
      message: 'A payment was recorded.',
      relatedId: 'appt-42',
    });

    const [, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(opts.body as string) as {
      notification: { relatedId?: string };
    };
    expect(payload.notification.relatedId).toBe('appt-42');
  });

  it('does not throw when the request fails', async () => {
    mockFetch.mockRejectedValue(new Error('network error'));

    await expect(
      createNotification({ uid: 'u1', type: 'system', title: 'T', message: 'M' })
    ).resolves.toBeUndefined();
  });

  it('does nothing when the user is unauthenticated', async () => {
    const { auth } = await import('@/lib/firebaseClient');
    (auth.currentUser!.getIdToken as ReturnType<typeof vi.fn>).mockResolvedValueOnce(undefined);

    await createNotification({ uid: 'u1', type: 'system', title: 'T', message: 'M' });

    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockAddDoc).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('createNotificationsForRole', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls /api/notify-role with roles and notification data', async () => {
    await createNotificationsForRole(['broker', 'director'], {
      type: 'appointment',
      title: 'New Appointment Request',
      message: 'A customer submitted a new appointment.',
    });

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/notify-role');
    expect(opts.method).toBe('POST');
    const headers = opts.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer mock-id-token');
    const body = JSON.parse(opts.body as string) as {
      roles: string[];
      notification: { type: string; title: string };
    };
    expect(body.roles).toEqual(['broker', 'director']);
    expect(body.notification.type).toBe('appointment');
    expect(body.notification.title).toBe('New Appointment Request');
  });

  it('does nothing when getIdToken returns null (unauthenticated)', async () => {
    const { auth } = await import('@/lib/firebaseClient');
    (auth.currentUser!.getIdToken as ReturnType<typeof vi.fn>).mockResolvedValueOnce(undefined);

    await createNotificationsForRole(['broker'], {
      type: 'system',
      title: 'T',
      message: 'M',
    });

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('does not throw when fetch rejects', async () => {
    mockFetch.mockRejectedValue(new Error('network error'));

    await expect(
      createNotificationsForRole(['broker'], { type: 'system', title: 'T', message: 'M' })
    ).resolves.toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('createNotificationsForUids', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls /api/notify-role with uids and notification data', async () => {
    await createNotificationsForUids(['cust-1', 'cust-2'], {
      type: 'financial',
      title: 'New Price Quotation',
      message: 'You have a new quotation.',
    });

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/notify-role');
    expect(opts.method).toBe('POST');
    const headers = opts.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer mock-id-token');
    const body = JSON.parse(opts.body as string) as {
      uids: string[];
      notification: { type: string; title: string };
    };
    expect(body.uids).toEqual(['cust-1', 'cust-2']);
    expect(body.notification.type).toBe('financial');
  });

  it('accepts the payment_reminder notification type', async () => {
    await createNotificationsForUids(['cust-1'], {
      type: 'payment_reminder',
      title: 'Payment Reminder',
      message: 'Your payment is due.',
    });

    expect(mockFetch).toHaveBeenCalledOnce();
    const [, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(opts.body as string) as { notification: { type: string } };
    expect(body.notification.type).toBe('payment_reminder');
  });

  it('does nothing when getIdToken returns null (unauthenticated)', async () => {
    const { auth } = await import('@/lib/firebaseClient');
    (auth.currentUser!.getIdToken as ReturnType<typeof vi.fn>).mockResolvedValueOnce(undefined);

    await createNotificationsForUids(['cust-1'], { type: 'system', title: 'T', message: 'M' });

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('does not throw when fetch rejects', async () => {
    mockFetch.mockRejectedValue(new Error('network error'));

    await expect(
      createNotificationsForUids(['cust-1'], { type: 'system', title: 'T', message: 'M' })
    ).resolves.toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('markNotificationRead', () => {
  it('calls updateDoc with { read: true }', async () => {
    mockUpdateDoc.mockResolvedValue(undefined);

    await markNotificationRead('notif-99');

    expect(mockUpdateDoc).toHaveBeenCalledOnce();
    const [, fields] = mockUpdateDoc.mock.calls[0];
    expect(fields).toEqual({ read: true });
  });

  it('does not throw when updateDoc rejects', async () => {
    mockUpdateDoc.mockRejectedValue(new Error('network error'));

    await expect(markNotificationRead('n1')).resolves.toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('markAllNotificationsRead', () => {
  it('batch-updates all unread notifications for the given uid', async () => {
    const mockRef1 = { id: 'n1' };
    const mockRef2 = { id: 'n2' };
    mockGetDocs.mockResolvedValue({
      empty: false,
      docs: [
        { ref: mockRef1, data: () => ({ read: false }) },
        { ref: mockRef2, data: () => ({ read: false }) },
      ],
    });

    await markAllNotificationsRead('user-1');

    expect(mockBatchUpdate).toHaveBeenCalledTimes(2);
    expect(mockBatchUpdate).toHaveBeenCalledWith(mockRef1, { read: true });
    expect(mockBatchUpdate).toHaveBeenCalledWith(mockRef2, { read: true });
    expect(mockBatchCommit).toHaveBeenCalledOnce();
  });

  it('does nothing and skips batch.commit when there are no unread notifications', async () => {
    mockGetDocs.mockResolvedValue({ empty: true, docs: [] });

    await markAllNotificationsRead('user-1');

    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('does not throw when getDocs rejects', async () => {
    mockGetDocs.mockRejectedValue(new Error('offline'));

    await expect(markAllNotificationsRead('user-1')).resolves.toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('clearAllNotifications', () => {
  const docsOf = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ ref: { id: `n${i}` }, data: () => ({}) }));

  it('deletes every notification of the given uid and reports success', async () => {
    mockGetDocs.mockResolvedValue({ empty: false, docs: docsOf(3) });

    await expect(clearAllNotifications('user-1')).resolves.toBe(true);

    expect(mockBatchDelete).toHaveBeenCalledTimes(3);
    expect(mockBatchCommit).toHaveBeenCalledOnce();
  });

  it('splits more than 450 deletes across batches (Firestore caps a batch at 500 writes)', async () => {
    mockGetDocs.mockResolvedValue({ empty: false, docs: docsOf(1000) });

    await expect(clearAllNotifications('user-1')).resolves.toBe(true);

    expect(mockBatchDelete).toHaveBeenCalledTimes(1000);
    expect(mockBatchCommit).toHaveBeenCalledTimes(3);
  });

  it('commits nothing for an empty inbox', async () => {
    mockGetDocs.mockResolvedValue({ empty: true, docs: [] });

    await expect(clearAllNotifications('user-1')).resolves.toBe(true);

    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('reports failure instead of throwing, so the bell can say so', async () => {
    mockGetDocs.mockRejectedValue(new Error('permission-denied'));

    await expect(clearAllNotifications('user-1')).resolves.toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// B84: the helpers were silent about a rejected notify, which is how a 403 on every
// staff-targeted restore went unnoticed from 2026-08-09 to 2026-09-12. They now log.
//
// They must still NOT throw: every archive/restore caller wraps its Firestore write and this
// call in ONE try/catch whose catch rolls back local state. Throwing here would make a failed
// notification undo a write that actually succeeded — a worse bug than the one being fixed.
// ─────────────────────────────────────────────────────────────────────────────
describe('B84 — a rejected notify is logged, never thrown', () => {
  const mockFetch = vi.fn();
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    errorSpy.mockRestore();
  });

  it('logs the status when a uid-targeted notify is refused', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 403, statusText: 'Forbidden' });

    await expect(createNotificationsForUids(['staff-1'], { type: 'account', title: 'T', message: 'M' }))
      .resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledOnce();
    const logged = String(errorSpy.mock.calls[0][0]);
    expect(logged).toContain('403');
    expect(logged).toContain('staff-1');
  });

  it('logs the status when a role-targeted notify is refused', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 403, statusText: 'Forbidden' });

    await expect(createNotificationsForRole(['owner'], { type: 'account', title: 'T', message: 'M' }))
      .resolves.toBeUndefined();

    expect(errorSpy).toHaveBeenCalledOnce();
    expect(String(errorSpy.mock.calls[0][0])).toContain('owner');
  });

  it('stays silent on a successful notify', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, statusText: 'OK' });

    await createNotificationsForUids(['customer-1'], { type: 'account', title: 'T', message: 'M' });

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('still does not throw when fetch itself rejects', async () => {
    mockFetch.mockRejectedValue(new Error('offline'));

    await expect(createNotificationsForUids(['customer-1'], { type: 'account', title: 'T', message: 'M' }))
      .resolves.toBeUndefined();
  });
});
