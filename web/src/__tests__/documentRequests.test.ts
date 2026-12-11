import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: { currentUser: null } }));

const updateDoc = vi.fn();
const addDoc = vi.fn();
const createNotification = vi.fn();
const createNotificationsForRole = vi.fn();

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})),
  collection: vi.fn(() => ({})),
  query: vi.fn(() => ({})),
  where: vi.fn(() => ({})),
  getDocs: vi.fn(async () => ({ docs: [] })),
  addDoc: (...args: unknown[]) => addDoc(...args),
  serverTimestamp: vi.fn(() => 'server-timestamp'),
  updateDoc: (...args: unknown[]) => updateDoc(...args),
}));

vi.mock('@/lib/notifications', () => ({
  createNotification: (...args: unknown[]) => createNotification(...args),
  createNotificationsForRole: (...args: unknown[]) => createNotificationsForRole(...args),
  createNotificationsForUids: vi.fn(async () => undefined),
}));

import { cancelDocumentRequest, customerDocumentStatusLabel, mapDocumentRequestDoc, respondToDocumentRequest } from '@/lib/documentRequests';
import { domainStatusHue, NEUTRAL_HUE } from '@/lib/statusColors';

/**
 * §4.4 of the 2026-08-31 team backlog. `staffNote` is a single string on the parent
 * document, written as `options.staffNote ?? ""` on every call -- so a later status
 * change with no note supplied (e.g. approved -> delivered) ERASES whatever the
 * previous response said. Fixed with an append-only history subcollection written
 * alongside the flat field, so every existing reader of `staffNote` keeps working
 * unchanged and nothing is ever lost.
 */

beforeEach(() => {
  updateDoc.mockReset();
  addDoc.mockReset();
  createNotification.mockReset();
  updateDoc.mockResolvedValue(undefined);
  addDoc.mockResolvedValue({});
  createNotification.mockResolvedValue(undefined);
  createNotificationsForRole.mockReset();
  createNotificationsForRole.mockResolvedValue(undefined);
});

describe('respondToDocumentRequest', () => {
  it('updates the flat staffNote field as before', async () => {
    await respondToDocumentRequest('d1', 'approved', {
      staffNote: 'Ready for pickup.',
      notifyUid: 'u1',
    });

    expect(updateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'approved', staffNote: 'Ready for pickup.' })
    );
  });

  it('records a history entry with the note on every response', async () => {
    await respondToDocumentRequest('d2', 'approved', {
      staffNote: 'Ready for pickup.',
      respondedBy: 'staff1',
      respondedByName: 'Jane',
      notifyUid: 'u1',
    });

    expect(addDoc).toHaveBeenCalledTimes(1);
    expect(addDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        note: 'Ready for pickup.',
        status: 'approved',
        respondedBy: 'staff1',
        respondedByName: 'Jane',
      })
    );
  });

  // The exact bug: a later call with no note must not erase the earlier one on the
  // flat field, and must still add its own (empty-note) entry to the history rather
  // than silently skipping it -- an approved->delivered transition with no note is a
  // real event worth keeping in the log.
  it('a later call with no note overwrites the flat field but adds an empty-note history entry', async () => {
    await respondToDocumentRequest('d3', 'approved', { staffNote: 'First note.', notifyUid: 'u1' });
    await respondToDocumentRequest('d3', 'delivered', { notifyUid: 'u1' });

    expect(addDoc).toHaveBeenCalledTimes(2);
    expect(addDoc).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({ note: 'First note.' })
    );
    expect(addDoc).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({ note: '' })
    );
  });

  it('does not throw when the history write fails -- it is best-effort', async () => {
    addDoc.mockRejectedValue(new Error('PERMISSION_DENIED'));

    await expect(
      respondToDocumentRequest('d4', 'approved', { staffNote: 'Note.', notifyUid: 'u1' })
    ).resolves.toBeUndefined();
    // The status update and the notification must both still happen.
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('still notifies the customer when the history write fails', async () => {
    addDoc.mockRejectedValue(new Error('unavailable'));

    await respondToDocumentRequest('d5', 'rejected', { staffNote: 'Missing signature.', notifyUid: 'u1' });

    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'u1', type: 'document_request', relatedId: 'd5' })
    );
  });
});

describe('cancelDocumentRequest (Bench, 2026-10-03: only a requested request)', () => {
  const req = { id: 'd9', status: 'requested' as const, documentType: 'Contract to Sell' as const, customerName: 'Maria Santos' };

  it('writes exactly status, cancelledAt and updatedAt (the three keys the rule allows)', async () => {
    await cancelDocumentRequest(req);
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc.mock.calls[0][1]).toEqual({
      status: 'cancelled',
      cancelledAt: 'server-timestamp',
      updatedAt: 'server-timestamp',
    });
  });

  it('tells the accountants, with the request id so the notice opens that request', async () => {
    await cancelDocumentRequest(req);
    expect(createNotificationsForRole).toHaveBeenCalledWith(['accountant'], {
      type: 'document_request',
      title: 'Document Request Cancelled',
      message: 'Maria Santos cancelled their request for a copy of: Contract to Sell.',
      relatedId: 'd9',
    });
  });

  it('refuses a request that is no longer requested, and writes nothing', async () => {
    await expect(cancelDocumentRequest({ ...req, status: 'approved' })).rejects.toThrow();
    expect(updateDoc).not.toHaveBeenCalled();
    expect(createNotificationsForRole).not.toHaveBeenCalled();
  });

  it('a failed notification does not undo or fail the cancel', async () => {
    createNotificationsForRole.mockRejectedValueOnce(new Error('offline'));
    await expect(cancelDocumentRequest(req)).resolves.toBeUndefined();
    expect(updateDoc).toHaveBeenCalledTimes(1);
  });

  it('maps cancelled and cancelledAt from Firestore', () => {
    const record = mapDocumentRequestDoc({
      id: 'd9',
      data: () => ({ customerId: 'u1', documentType: 'Contract to Sell', status: 'cancelled', cancelledAt: new Date(5) }),
    });
    expect(record.status).toBe('cancelled');
    expect(record.cancelledAt).toEqual(new Date(5));
  });

  it('draws cancelled as neutral: nobody is waiting on it and it is not done', () => {
    expect(domainStatusHue('request', 'cancelled')).toBe(NEUTRAL_HUE);
  });
});

describe('customerDocumentStatusLabel', () => {
  it('names every status, and a cancelled request never reads as delivered', () => {
    expect(customerDocumentStatusLabel('requested')).toBe('Awaiting review');
    expect(customerDocumentStatusLabel('approved')).toBe('Approved — preparing');
    expect(customerDocumentStatusLabel('rejected')).toBe('Rejected');
    expect(customerDocumentStatusLabel('delivered')).toBe('Delivered');
    expect(customerDocumentStatusLabel('cancelled')).toBe('Cancelled by you');
  });
});

describe('an unexpected stored status (security review, 2026-10-03)', () => {
  it('maps to "unknown", never to requested (which would offer Cancel) or delivered', () => {
    const record = mapDocumentRequestDoc({ id: 'd1', data: () => ({ customerId: 'u1', status: 'archived-by-script' }) });
    expect(record.status).toBe('unknown');
    expect(customerDocumentStatusLabel(record.status)).toBe('Status unavailable');
  });

  it('a missing status still reads as requested, as before', () => {
    expect(mapDocumentRequestDoc({ id: 'd1', data: () => ({ customerId: 'u1' }) }).status).toBe('requested');
  });
});
