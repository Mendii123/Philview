import { describe, it, expect, vi, beforeEach } from 'vitest';

const { pushToUids } = vi.hoisted(() => ({ pushToUids: vi.fn() }));
vi.mock('@/lib/serverPush', () => ({ pushToUids }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TS' } }));

import type { App } from 'firebase-admin/app';
import type { Firestore } from 'firebase-admin/firestore';
import { notifyRolesServer } from '@/lib/serverNotify';

const notice = { type: 'appointment', title: 'T', message: 'M', relatedId: 'a1' };

function fakeDb(users: { id: string; archived?: boolean }[], failCommit = false) {
  const writes: Record<string, unknown>[] = [];
  const db = {
    collection: (name: string) => ({
      where: () => ({ get: async () => ({ docs: users.map((u) => ({ id: u.id, data: () => ({ archived: u.archived }) })) }) }),
      doc: () => ({ path: name }),
    }),
    batch: () => ({
      set: (_ref: unknown, data: Record<string, unknown>) => writes.push(data),
      commit: async () => {
        if (failCommit) throw new Error('commit failed');
      },
    }),
  } as unknown as Firestore;
  return { db, writes };
}

describe('notifyRolesServer', () => {
  beforeEach(() => pushToUids.mockReset());

  it('writes one unread notice per non-archived holder, then pushes to the same uids', async () => {
    const { db, writes } = fakeDb([{ id: 'a' }, { id: 'b', archived: true }, { id: 'c' }]);
    await notifyRolesServer({} as App, db, ['broker'], notice, 'test');
    expect(writes.map((w) => w.uid)).toEqual(['a', 'c']);
    expect(writes[0]).toMatchObject({ ...notice, read: false, createdAt: 'SERVER_TS' });
    expect(pushToUids).toHaveBeenCalledWith({}, ['a', 'c'], notice);
  });

  it('writes and pushes nothing when every holder is archived', async () => {
    const { db, writes } = fakeDb([{ id: 'a', archived: true }]);
    await notifyRolesServer({} as App, db, ['broker'], notice, 'test');
    expect(writes).toEqual([]);
    expect(pushToUids).not.toHaveBeenCalled();
  });

  it('never throws and never pushes when the record write fails (record first, push second)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db } = fakeDb([{ id: 'a' }], true);
    await expect(notifyRolesServer({} as App, db, ['broker'], notice, 'test')).resolves.toBeUndefined();
    expect(pushToUids).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
