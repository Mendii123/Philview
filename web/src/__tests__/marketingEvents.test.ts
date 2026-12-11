import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: {} }));

const addDoc = vi.fn();
const updateDoc = vi.fn();
const deleteDoc = vi.fn();
const createNotificationsForRole = vi.fn();

vi.mock('firebase/firestore', () => ({
  addDoc: (...args: unknown[]) => addDoc(...args),
  collection: vi.fn(() => 'col-ref'),
  deleteDoc: (...args: unknown[]) => deleteDoc(...args),
  doc: vi.fn(() => ({ id: 'event-1' })),
  onSnapshot: vi.fn(),
  updateDoc: (...args: unknown[]) => updateDoc(...args),
}));

vi.mock('@/lib/notifications', () => ({
  createNotificationsForRole: (...args: unknown[]) => createNotificationsForRole(...args),
}));

import {
  createMarketingEvent,
  updateMarketingEvent,
  deleteMarketingEvent,
  MARKETING_EVENT_TYPES,
} from '@/lib/marketingEvents';

beforeEach(() => {
  addDoc.mockReset();
  updateDoc.mockReset();
  deleteDoc.mockReset();
  createNotificationsForRole.mockReset();
  addDoc.mockResolvedValue({ id: 'event-1' });
  updateDoc.mockResolvedValue(undefined);
  deleteDoc.mockResolvedValue(undefined);
  createNotificationsForRole.mockResolvedValue(undefined);
});

const baseInput = {
  title: 'Wedding Reception',
  type: 'Event' as const,
  venueId: 'venue-1',
  startAt: '2026-10-01T14:00:00.000Z',
  endAt: '2026-10-01T17:00:00.000Z',
  status: 'Pending' as const,
  assignedTo: 'coordinator-uid',
};

describe('createMarketingEvent', () => {
  it('writes the event with ISO timestamps, never serverTimestamp', async () => {
    const id = await createMarketingEvent(baseInput);
    expect(id).toBe('event-1');
    const payload = addDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.title).toBe('Wedding Reception');
    expect(payload.status).toBe('Pending');
    expect(typeof payload.createdAt).toBe('string');
    expect(typeof payload.updatedAt).toBe('string');
  });

  it('notifies the marketing role, not any other role', async () => {
    await createMarketingEvent(baseInput);
    expect(createNotificationsForRole).toHaveBeenCalledWith(
      ['marketing'],
      expect.objectContaining({ type: 'marketing_event', relatedId: 'event-1' })
    );
  });

  it('omits an unset venueId rather than writing undefined', async () => {
    const { venueId: _venueId, ...withoutVenue } = baseInput;
    await createMarketingEvent({ ...withoutVenue, type: 'Follow-up' });
    const payload = addDoc.mock.calls[0][1] as Record<string, unknown>;
    expect('venueId' in payload).toBe(false);
  });
});

describe('updateMarketingEvent', () => {
  it('updates only the given fields plus updatedAt', async () => {
    await updateMarketingEvent('event-1', { status: 'Cancelled' });
    const payload = updateDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.status).toBe('Cancelled');
    expect(typeof payload.updatedAt).toBe('string');
    expect('title' in payload).toBe(false);
  });
});

describe('deleteMarketingEvent', () => {
  it('deletes the document', async () => {
    await deleteMarketingEvent('event-1');
    expect(deleteDoc).toHaveBeenCalled();
  });
});

describe('MARKETING_EVENT_TYPES', () => {
  it('offers every type the coordinator asked for, Venue Consultation included (testing backlog 6.2)', () => {
    expect(MARKETING_EVENT_TYPES).toEqual(['Event', 'Venue Consultation', 'Customer Meeting', 'Follow-up', 'Deadline/Reminder']);
  });

  it('is the one list the calendar page offers, not a second hand-kept copy', () => {
    const page = readFileSync(
      join(process.cwd(), 'src', 'components', 'dashboards', 'marketing', 'MarketingCalendarPage.tsx'),
      'utf8',
    );
    expect(page).toMatch(/MARKETING_EVENT_TYPES/);
    expect(page).not.toMatch(/'Customer Meeting'/);
  });
});
