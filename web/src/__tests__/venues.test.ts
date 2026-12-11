import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/firebaseClient', () => ({ db: {} }));

const addDoc = vi.fn();
const updateDoc = vi.fn();

vi.mock('firebase/firestore', () => ({
  addDoc: (...args: unknown[]) => addDoc(...args),
  collection: vi.fn(() => 'col-ref'),
  doc: vi.fn(() => ({ id: 'venue-1' })),
  onSnapshot: vi.fn(),
  updateDoc: (...args: unknown[]) => updateDoc(...args),
}));

import { createVenue, updateVenue, archiveVenue } from '@/lib/venues';

beforeEach(() => {
  addDoc.mockReset();
  updateDoc.mockReset();
  addDoc.mockResolvedValue({ id: 'venue-1' });
  updateDoc.mockResolvedValue(undefined);
});

describe('createVenue', () => {
  it('writes name/capacity/notes with active=true and ISO timestamps, never serverTimestamp', async () => {
    const id = await createVenue({ name: 'Grand Ballroom', capacity: 150 });
    expect(id).toBe('venue-1');
    const payload = addDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.name).toBe('Grand Ballroom');
    expect(payload.capacity).toBe(150);
    expect(payload.active).toBe(true);
    expect(typeof payload.createdAt).toBe('string');
    expect(() => new Date(payload.createdAt as string).toISOString()).not.toThrow();
  });

  it('omits an unset optional field rather than writing undefined', async () => {
    await createVenue({ name: 'Model Unit A' });
    const payload = addDoc.mock.calls[0][1] as Record<string, unknown>;
    expect('capacity' in payload).toBe(false);
    expect('notes' in payload).toBe(false);
  });
});

describe('updateVenue', () => {
  it('updates only the given fields plus updatedAt', async () => {
    await updateVenue('venue-1', { capacity: 200 });
    const payload = updateDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.capacity).toBe(200);
    expect(typeof payload.updatedAt).toBe('string');
    expect('name' in payload).toBe(false);
  });
});

describe('archiveVenue', () => {
  it('sets active false rather than deleting the document', async () => {
    await archiveVenue('venue-1');
    const payload = updateDoc.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.active).toBe(false);
  });
});
