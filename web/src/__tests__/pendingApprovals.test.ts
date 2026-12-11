import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/firebaseClient', () => ({ db: {} }));

const updateDoc = vi.fn();
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'col-ref'),
  doc: vi.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
  onSnapshot: vi.fn(),
  updateDoc: (...args: unknown[]) => updateDoc(...args),
}));

import { withdrawPendingApproval } from '@/lib/pendingApprovals';

beforeEach(() => {
  updateDoc.mockReset();
  updateDoc.mockResolvedValue(undefined);
});

describe('withdrawPendingApproval', () => {
  it('records the request as rejected by the reviewer, with the reason', async () => {
    await withdrawPendingApproval('req-1', { id: 'dir-1', name: 'Dana Director' }, 'Cancelled by the Director');

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [ref, payload] = updateDoc.mock.calls[0];
    expect(ref).toEqual({ path: 'pendingApprovals/req-1' });
    expect(payload).toMatchObject({
      status: 'rejected',
      reviewedBy: 'dir-1',
      reviewedByName: 'Dana Director',
      rejectionReason: 'Cancelled by the Director',
    });
    expect(typeof payload.reviewedAt).toBe('string');
  });

  it('writes only keys the pendingApprovals update rule allows', async () => {
    await withdrawPendingApproval('req-1', { id: 'dir-1', name: 'Dana' }, 'reason');
    const payload = updateDoc.mock.calls[0][1] as Record<string, unknown>;
    const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');
    const allowed = /match \/pendingApprovals\/\{docId\}[\s\S]*?changedKeys\(\)\.hasOnly\(\[([^\]]*)\]\)/.exec(rules);
    expect(allowed).not.toBeNull();
    const allowList = (allowed?.[1] ?? '').split(',').map((key) => key.trim().replace(/'/g, ''));
    expect(Object.keys(payload).every((key) => allowList.includes(key))).toBe(true);
  });
});
