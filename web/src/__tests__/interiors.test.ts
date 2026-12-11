import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: { currentUser: null } }));

/**
 * QA #14: a customer was pushed "Interior Request Update ... has been approved." FIVE identical
 * times, because every extra Approve click wrote the doc and notified again. These run
 * `respondToInteriorRequest` against an in-memory document through a mocked `runTransaction`, so
 * the transaction's read-then-decide is exercised for real.
 */
const store = new Map<string, Record<string, unknown>>();
const updates: Array<{ id: string; data: Record<string, unknown> }> = [];
const createNotification = vi.fn();

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, collection: string, id: string) => ({ path: `${collection}/${id}`, id })),
  serverTimestamp: vi.fn(() => 'server-timestamp'),
  runTransaction: vi.fn(async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
    // Writes are buffered and applied only if the callback resolves, as a real transaction does.
    const pending: Array<{ id: string; data: Record<string, unknown> }> = [];
    const tx = {
      get: async (ref: { id: string }) => {
        const data = store.get(ref.id);
        return { exists: () => data !== undefined, data: () => (data ? { ...data } : undefined) };
      },
      update: (ref: { id: string }, data: Record<string, unknown>) => {
        pending.push({ id: ref.id, data });
      },
    };
    const result = await fn(tx);
    for (const write of pending) {
      store.set(write.id, { ...store.get(write.id), ...write.data });
      updates.push(write);
    }
    return result;
  }),
}));

vi.mock('@/lib/notifications', () => ({
  createNotification: (...args: unknown[]) => createNotification(...args),
  createNotificationsForRole: vi.fn(async () => undefined),
  createNotificationsForUids: vi.fn(async () => undefined),
}));

import { respondToInteriorRequest } from '@/lib/interiors';

const ID = 'customer-1_property-9';
const options = {
  respondedBy: 'director-1',
  respondedByName: 'Dana Director',
  notifyUid: 'customer-1',
  propertyName: 'Caller copy',
};

beforeEach(() => {
  store.clear();
  updates.length = 0;
  createNotification.mockReset();
  store.set(ID, { status: 'Pending', userId: 'customer-1', propertyName: 'Casa Uno' });
});

describe('respondToInteriorRequest', () => {
  it('a first approval records the decision and notifies the customer once', async () => {
    await expect(respondToInteriorRequest(ID, 'Approved', options)).resolves.toBe(true);
    expect(store.get(ID)?.status).toBe('Approved');
    expect(updates).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('a REPEATED identical approval writes nothing and sends no second notification', async () => {
    await respondToInteriorRequest(ID, 'Approved', options);
    await expect(respondToInteriorRequest(ID, 'Approved', options)).resolves.toBe(false);
    await expect(respondToInteriorRequest(ID, 'Approved', options)).resolves.toBe(false);
    expect(updates).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('a real change of mind still goes through and still notifies', async () => {
    await respondToInteriorRequest(ID, 'Approved', options);
    await expect(respondToInteriorRequest(ID, 'Rejected', { ...options, staffNote: 'Wall unit too deep.' })).resolves.toBe(true);
    expect(store.get(ID)?.status).toBe('Rejected');
    expect(createNotification).toHaveBeenCalledTimes(2);
  });

  it('the notification says what was decided: the property (from the document), the decision and who made it', async () => {
    await respondToInteriorRequest(ID, 'Approved', { ...options, staffNote: 'Lovely layout.' });
    expect(createNotification).toHaveBeenCalledWith({
      uid: 'customer-1',
      type: 'interior_request',
      title: 'Interior Design Approved',
      message: 'Your interior design for Casa Uno has been approved by Dana Director. Note: Lovely layout.',
      relatedId: ID,
    });
  });

  it('falls back to the caller property name, and to the document userId, when those are missing', async () => {
    store.set(ID, { status: 'Pending', userId: 'customer-7' });
    await respondToInteriorRequest(ID, 'Rejected', { ...options, notifyUid: '' });
    const [notice] = createNotification.mock.calls[0] as [Record<string, unknown>];
    expect(notice.uid).toBe('customer-7');
    expect(notice.title).toBe('Interior Design Rejected');
    expect(notice.message).toBe('Your interior design for Caller copy has been rejected by Dana Director.');
  });

  it('a missing request throws and notifies nobody', async () => {
    store.clear();
    await expect(respondToInteriorRequest(ID, 'Approved', options)).rejects.toThrow(/not found/);
    expect(createNotification).not.toHaveBeenCalled();
  });
});
