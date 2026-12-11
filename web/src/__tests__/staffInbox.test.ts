import { describe, it, expect } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import { staffMailRecipient } from '@/lib/staffInbox';

/** A fake Admin Firestore holding one doc per `collection/uid` path. */
function fakeDb(docs: Record<string, Record<string, unknown> | undefined>): Firestore {
  return {
    collection: (name: string) => ({
      doc: (id: string) => ({ get: async () => ({ data: () => docs[`${name}/${id}`] }) }),
    }),
  } as unknown as Firestore;
}

// The M17 root cause (mock defense 2026-10-21): codes went to the @philview.org address and bounced.
describe('staffMailRecipient', () => {
  it('prefers the forward, then the saved personal inbox, then the account email', async () => {
    const both = fakeDb({
      'staffMailForwards/u1': { forwardTo: 'forward@gmail.com' },
      'staffPersonalInboxes/u1': { email: 'personal@gmail.com' },
    });
    expect(await staffMailRecipient(both, 'u1', 'u1@philview.org')).toBe('forward@gmail.com');

    const personalOnly = fakeDb({ 'staffPersonalInboxes/u1': { email: 'personal@gmail.com' } });
    expect(await staffMailRecipient(personalOnly, 'u1', 'u1@philview.org')).toBe('personal@gmail.com');

    expect(await staffMailRecipient(fakeDb({}), 'u1', 'old@gmail.com')).toBe('old@gmail.com');
  });

  it('skips an empty or malformed forward rather than mailing nowhere', async () => {
    const db = fakeDb({
      'staffMailForwards/u1': { forwardTo: '' },
      'staffPersonalInboxes/u1': { email: 42 },
    });
    expect(await staffMailRecipient(db, 'u1', 'u1@philview.org')).toBe('u1@philview.org');
  });
});
