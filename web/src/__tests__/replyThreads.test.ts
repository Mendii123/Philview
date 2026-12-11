import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: {} }));

import { canFollowUp, canReply, toThreadMessage, whoseTurn } from '@/lib/replyThreads';

describe('reply turns (team QA 2026-10-25)', () => {
  it('an inquiry starts on staff, then alternates', () => {
    expect(whoseTurn('inquiries', undefined)).toBe('staff');
    expect(canReply('inquiries', 'client', undefined)).toBe(false);
    expect(canReply('inquiries', 'staff', 'client')).toBe(false);
    expect(canReply('inquiries', 'client', 'client')).toBe(true);
  });

  it('either side may start an appointment thread', () => {
    expect(whoseTurn('appointments', undefined)).toBe('either');
    expect(canReply('appointments', 'client', undefined)).toBe(true);
    expect(canReply('appointments', 'staff', undefined)).toBe(true);
    expect(canReply('appointments', 'client', 'staff')).toBe(false);
  });
});

describe('inquiry follow-up', () => {
  const now = new Date('2026-10-25T12:00:00Z');
  it('is offered while an open inquiry waits on staff, once a day', () => {
    expect(canFollowUp({ status: 'New' }, now)).toBe(true);
    expect(canFollowUp({ status: 'New', followUpAt: new Date('2026-10-25T01:00:00Z') }, now)).toBe(false);
    expect(canFollowUp({ status: 'New', followUpAt: new Date('2026-10-24T11:00:00Z') }, now)).toBe(true);
  });
  it('is not offered when it is the customer\'s turn or the inquiry is resolved', () => {
    expect(canFollowUp({ status: 'In Progress', nextReplyBy: 'client' }, now)).toBe(false);
    expect(canFollowUp({ status: 'Resolved' }, now)).toBe(false);
  });
});

describe('toThreadMessage', () => {
  it('reads a history entry with no author as staff', () => {
    expect(toThreadMessage('a', { message: 'Hello' })).toMatchObject({ author: 'staff', message: 'Hello' });
    expect(toThreadMessage('b', { message: 'Hi', author: 'client', authorName: 'Ana' })).toMatchObject({ author: 'client', authorName: 'Ana' });
  });
});
