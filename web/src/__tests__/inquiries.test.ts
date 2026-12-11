import { describe, it, expect, vi, beforeEach } from 'vitest';

// `@/lib/inquiries` pulls in firebaseClient for its Firestore helpers, which calls
// `getAuth()` at module load and throws under vitest — mocked the same way
// wishlist/properties/financial already do it.
vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: { currentUser: null } }));

const updateDoc = vi.fn();
const addDoc = vi.fn();
const createNotification = vi.fn();

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})),
  collection: vi.fn(() => ({})),
  query: vi.fn(() => ({})),
  where: vi.fn(() => ({})),
  getDocs: vi.fn(async () => ({ docs: [] })),
  addDoc: (...args: unknown[]) => addDoc(...args),
  serverTimestamp: vi.fn(() => 'server-timestamp'),
  updateDoc: (...args: unknown[]) => updateDoc(...args),
  Timestamp: class {},
}));

vi.mock('@/lib/notifications', () => ({
  createNotification: (...args: unknown[]) => createNotification(...args),
  createNotificationsForRole: vi.fn(async () => undefined),
  createNotificationsForUids: vi.fn(async () => undefined),
}));

import {
  sendInquiryResponse,
  inquiryResponseFeedback,
  type InquiryResponseOutcome,
} from '@/lib/inquiries';

/**
 * Filed from the 2026-08-31 team testing pass, §4.2 — reported as "walang respond sa
 * customer" (no response reaches the customer).
 *
 * The premise check inverted the item. The broker→customer flow is wired correctly end
 * to end: every call site passes `notifyUid`, notifications route through
 * `/api/notify-role`, both inquiry-creation paths set `userId`, the public contact form
 * sends an ID token when signed in, and `ClientDashboard` renders `inquiry.response`.
 *
 * What was wrong is that TWO outcomes were silent, and both look exactly like success:
 * a rejected write (nothing shown, dialog just sits there), and a response to an
 * inquiry that has no owner to reach. These tests pin the distinction.
 */

beforeEach(() => {
  updateDoc.mockReset();
  addDoc.mockReset();
  createNotification.mockReset();
  updateDoc.mockResolvedValue(undefined);
  addDoc.mockResolvedValue({});
  createNotification.mockResolvedValue(undefined);
});

describe('sendInquiryResponse', () => {
  it('reports "sent" when the inquiry has an owner and the write succeeds', async () => {
    const outcome = await sendInquiryResponse({ id: 'i1', userId: 'u1' }, 'Here are the next steps.');

    expect(outcome).toBe<InquiryResponseOutcome>('sent');
    expect(updateDoc).toHaveBeenCalledTimes(1);
  });

  it('notifies the owner rather than relying on them to re-check the page', async () => {
    await sendInquiryResponse({ id: 'i1', userId: 'u1' }, 'Here are the next steps.');

    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'u1', type: 'inquiry', relatedId: 'i1' })
    );
  });

  // The sharpest case. An anonymous /api/contact submission carries NO `userId` at all,
  // deliberately — there is no owner to grant, so those inquiries are staff-only by
  // design. A response to one is saved and is visible to staff, but the customer can
  // never see it (`fetchInquiriesForUser` queries `where userId == uid`) and no
  // notification is sent for want of a target. Before this, staff were told nothing.
  it('distinguishes a saved-but-unreachable response from a delivered one', async () => {
    const outcome = await sendInquiryResponse({ id: 'i2', userId: undefined }, 'Thanks for reaching out.');

    expect(outcome).toBe<InquiryResponseOutcome>('saved_unreachable');
    expect(updateDoc).toHaveBeenCalledTimes(1); // it IS saved
    expect(createNotification).not.toHaveBeenCalled(); // but nobody is told
  });

  // Firestore's `updateDoc` resolves on SERVER ack, so a rejection here is a real
  // refusal rather than the local-cache illusion B38 documents on the mobile side.
  it('reports "failed" when the server rejects the write', async () => {
    updateDoc.mockRejectedValue(new Error('PERMISSION_DENIED'));

    const outcome = await sendInquiryResponse({ id: 'i3', userId: 'u1' }, 'Anything');

    expect(outcome).toBe<InquiryResponseOutcome>('failed');
  });

  it('does not claim delivery when the write failed, even for an owned inquiry', async () => {
    updateDoc.mockRejectedValue(new Error('unavailable'));

    const outcome = await sendInquiryResponse({ id: 'i4', userId: 'u1' }, 'Anything');

    expect(outcome).not.toBe('sent');
  });

  // §4.1 -- `inquiries.response` is a single string, overwritten by every reply, so a
  // second staff member responding erased the first with no record it ever existed.
  describe('response history (§4.1)', () => {
    it('records a history entry alongside the flat field on every response', async () => {
      await sendInquiryResponse({ id: 'i5', userId: 'u1' }, 'Here is the answer.');

      expect(addDoc).toHaveBeenCalledTimes(1);
      expect(addDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ message: 'Here is the answer.', status: 'Resolved' })
      );
    });

    it('does not fail the response when the history write fails -- it is best-effort', async () => {
      addDoc.mockRejectedValue(new Error('PERMISSION_DENIED'));

      const outcome = await sendInquiryResponse({ id: 'i6', userId: 'u1' }, 'Anything');

      // The customer-facing write already succeeded; losing one history row must not
      // turn a real delivery into a reported failure.
      expect(outcome).toBe<InquiryResponseOutcome>('sent');
      expect(updateDoc).toHaveBeenCalledTimes(1);
    });
  });
});

describe('inquiryResponseFeedback', () => {
  it('surfaces a failure as an error the staff member can act on', () => {
    const { level, message } = inquiryResponseFeedback('failed');

    expect(level).toBe('error');
    expect(message).toMatch(/could not save/i);
    // It must say nothing was sent, or the staff member walks away believing it landed.
    expect(message).toMatch(/nothing was sent/i);
  });

  it('warns — not celebrates — when the response cannot reach the customer', () => {
    const { level, message } = inquiryResponseFeedback('saved_unreachable');

    expect(level).toBe('warning');
    expect(message).toMatch(/cannot see it/i);
    expect(message).toMatch(/not notified/i);
  });

  it('confirms a real delivery', () => {
    const { level, message } = inquiryResponseFeedback('sent');

    expect(level).toBe('success');
    expect(message).toMatch(/sent to the customer/i);
  });

  // "Mark Resolved" re-sends whatever response is already on the record; telling that
  // staff member their "response was sent" describes an action they did not take.
  it('words the resolve action differently from the respond action', () => {
    const respond = inquiryResponseFeedback('sent', 'respond');
    const resolve = inquiryResponseFeedback('sent', 'resolve');

    expect(respond.message).not.toBe(resolve.message);
    expect(resolve.message).toMatch(/marked resolved/i);
  });

  it('words a failed resolve as a failed resolve, not a failed response', () => {
    const resolve = inquiryResponseFeedback('failed', 'resolve');

    expect(resolve.level).toBe('error');
    expect(resolve.message).toMatch(/mark this resolved/i);
  });

  it('defaults to the respond wording when no action is given', () => {
    expect(inquiryResponseFeedback('sent')).toEqual(inquiryResponseFeedback('sent', 'respond'));
  });
});
