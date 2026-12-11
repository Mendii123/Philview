import { describe, it, expect } from 'vitest';
import { REJECTED_VISIBLE_DAYS, visibleSubmissions } from '@/lib/submissionStatus';
import type { PendingApproval } from '@/types/pendingApproval';

const NOW = Date.parse('2026-10-20T14:30:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const approval = (over: Partial<PendingApproval>): PendingApproval => ({
  id: 'p', type: 'financial_transaction', status: 'pending', submittedBy: 'acc', submittedByName: 'Jane',
  submittedByRole: 'accountant', submittedAt: '2026-10-20T14:10:00.000Z', summary: 's', data: {}, ...over,
});

describe('visibleSubmissions (QA 2026-10-20: a recorded transaction never appeared)', () => {
  it('shows every pending request of the asked type, newest first', () => {
    const list = visibleSubmissions([
      approval({ id: 'old', submittedAt: '2026-10-01T00:00:00.000Z' }),
      approval({ id: 'new', submittedAt: '2026-10-20T14:22:00.000Z' }),
      approval({ id: 'sched', type: 'payment_schedule' }),
    ], 'financial_transaction', NOW);
    expect(list.map((a) => a.id)).toEqual(['new', 'old']);
  });

  it('drops approved ones, which are in the real list now', () => {
    expect(visibleSubmissions([approval({ status: 'approved' })], 'financial_transaction', NOW)).toEqual([]);
  });

  it('keeps a rejection for a week so the reason is seen, then drops it', () => {
    const recent = approval({ id: 'r1', status: 'rejected', reviewedAt: new Date(NOW - 2 * DAY).toISOString() });
    const stale = approval({ id: 'r2', status: 'rejected', reviewedAt: new Date(NOW - (REJECTED_VISIBLE_DAYS + 1) * DAY).toISOString() });
    expect(visibleSubmissions([recent, stale], 'financial_transaction', NOW).map((a) => a.id)).toEqual(['r1']);
  });
});
