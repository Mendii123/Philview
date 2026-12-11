import { describe, it, expect, vi, beforeEach } from 'vitest';

const firestore = vi.hoisted(() => ({
  getDoc: vi.fn(),
  commit: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@/lib/firebaseClient', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn(() => ({})),
  getDoc: firestore.getDoc,
  getDocs: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  serverTimestamp: vi.fn(),
  Timestamp: { fromMillis: vi.fn() },
  writeBatch: vi.fn(() => ({ set: firestore.set, delete: firestore.delete, commit: firestore.commit })),
}));

import { archiveCurrentConversation } from '@/lib/chatHistory';
import { CONTACT_SUBJECTS, CONTACT_SUBJECT_DEPARTMENT, isContactFormInquiry, isPlainEmail } from '@/lib/contactSubjects';
import { documentRequestProblem } from '@/lib/documentRequestTypes';
import { REPEAT_COOLDOWN_MS, runGuardedWrite } from '@/lib/guardedWrite';
import { marketingScheduleAppointment, marketingScheduleProblem } from '@/lib/marketingSchedule';
import { isScheduleOverdue } from '@/lib/scheduleOverdue';

describe('sign-out archives the conversation (QG-15)', () => {
  beforeEach(() => vi.clearAllMocks());

  const message = (text: string, isBot: boolean) => ({ id: '2', text, isBot, timestamp: new Date().toISOString() });

  it('moves a conversation the customer took part in to the past ones and empties current', async () => {
    firestore.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ messages: [message('hello', false), message('Hi', true)] }),
    });
    await archiveCurrentConversation('u1');
    expect(firestore.set).toHaveBeenCalledTimes(1);
    expect(firestore.delete).toHaveBeenCalledTimes(1);
    expect(firestore.commit).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when there is no conversation, so staff sign-outs cost one read', async () => {
    firestore.getDoc.mockResolvedValue({ exists: () => false, data: () => undefined });
    await archiveCurrentConversation('u1');
    expect(firestore.commit).not.toHaveBeenCalled();
  });
});

describe('Contact Us subjects (QG-5, QG-8)', () => {
  it('offers exactly the five subjects, each with its team', () => {
    expect(CONTACT_SUBJECTS).toEqual(['Residential Inquiry', 'Industrial Inquiry', 'Commercial Inquiry', 'Financial Inquiry', 'Venues & Events Inquiry']);
    expect(CONTACT_SUBJECT_DEPARTMENT['Financial Inquiry']).toBe('accountant');
    expect(CONTACT_SUBJECT_DEPARTMENT['Venues & Events Inquiry']).toBe('marketing');
    expect(CONTACT_SUBJECT_DEPARTMENT['Commercial Inquiry']).toBe('broker');
  });

  it('recognises what /api/contact stores, old subjects included', () => {
    expect(isContactFormInquiry('[Residential Inquiry] hello')).toBe(true);
    expect(isContactFormInquiry('[Job Application] asdasd')).toBe(true);
    expect(isContactFormInquiry('How much is Tierra Vista?')).toBe(false);
    expect(isContactFormInquiry(undefined)).toBe(false);
  });
});

describe('documentRequestProblem (QG-22, QG-6)', () => {
  it('requires a note for Other only', () => {
    expect(documentRequestProblem('Other', '   ', [])).toMatch(/note/i);
    expect(documentRequestProblem('Other', 'my title', [])).toBeNull();
    expect(documentRequestProblem('Contract to Sell', '', [])).toBeNull();
  });

  it('refuses an identical request still waiting, but not one already handled', () => {
    const waiting = [{ documentType: 'Contract to Sell', notes: 'Block 1', status: 'requested' }];
    expect(documentRequestProblem('Contract to Sell', ' Block 1 ', waiting)).toMatch(/already/i);
    expect(documentRequestProblem('Contract to Sell', 'Block 2', waiting)).toBeNull();
    expect(documentRequestProblem('Contract to Sell', 'Block 1', [{ ...waiting[0], status: 'delivered' }])).toBeNull();
  });
});

describe('a saved write cannot repeat straight away (QG-6)', () => {
  const run = (write: () => Promise<string>, recent: Map<string, number>, key = 'a') =>
    runGuardedWrite({ key, pendingKey: null, setPendingKey: vi.fn(), write, onError: vi.fn(), recent });

  it('suppresses the same key inside the cooldown, and lets it run after', async () => {
    vi.useFakeTimers();
    const write = vi.fn().mockResolvedValue('ok');
    const recent = new Map<string, number>();
    await run(write, recent);
    await run(write, recent);
    expect(write).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(REPEAT_COOLDOWN_MS + 1);
    await run(write, recent);
    expect(write).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('leaves another row alone, and a failed write can be retried at once', async () => {
    const recent = new Map<string, number>();
    const write = vi.fn().mockResolvedValue('ok');
    await run(write, recent, 'row-1');
    await run(write, recent, 'row-2');
    expect(write).toHaveBeenCalledTimes(2);

    const failing = vi.fn().mockRejectedValue(new Error('no'));
    await run(failing, recent, 'row-3');
    await run(failing, recent, 'row-3');
    expect(failing).toHaveBeenCalledTimes(2);
  });
});

describe('isPlainEmail: the mailto link on a Contact Us inquiry', () => {
  it('takes an ordinary address and refuses one carrying mailto parameters', () => {
    expect(isPlainEmail('juan.dela-cruz+pv@example.com.ph')).toBe(true);
    for (const bad of ['a@b.co?bcc=x@y.zz', 'a@b.co&cc=x@y.zz', 'a%40b@c.co', 'a@b.co#x', 'a b@c.co', '', undefined]) {
      expect(isPlainEmail(bad), String(bad)).toBe(false);
    }
  });
});

describe('isScheduleOverdue (QG-13)', () => {
  const now = Date.parse('2026-11-01T00:00:00Z');
  const pay = (status: string, dueDate: Date | string) => ({ status, dueDate });

  it('reads the date, so a stored "pending" past its due date is overdue', () => {
    expect(isScheduleOverdue({ payments: [pay('pending', new Date('2026-10-01'))] }, now)).toBe(true);
    expect(isScheduleOverdue({ payments: [pay('pending', '2026-10-01')] }, now)).toBe(true);
  });

  it('a paid or future payment is not overdue', () => {
    expect(isScheduleOverdue({ payments: [pay('paid', new Date('2026-10-01')), pay('pending', new Date('2026-12-01'))] }, now)).toBe(false);
  });
});

describe('a Marketing calendar entry for a customer (QG-20)', () => {
  it('becomes a confirmed marketing appointment with no property', () => {
    const row = marketingScheduleAppointment({ title: ' Venue walk ', date: '2026-11-10', time: '14:30', eventType: 'Client Meeting' });
    expect(row).toMatchObject({ propertyId: 'n/a', propertyName: 'Venue walk', status: 'Confirmed', department: 'marketing', eventCategory: 'consultation' });
    expect(row).not.toHaveProperty('notes'); // the team's own, and a customer reads this row
  });

  it('refuses a missing title or a malformed date or time', () => {
    expect(marketingScheduleProblem({ title: '', date: '2026-11-10', time: '14:30' })).toMatch(/title/i);
    expect(marketingScheduleProblem({ title: 'x', date: '10/11/2026', time: '14:30' })).toMatch(/date/i);
    expect(marketingScheduleProblem({ title: 'x', date: '2026-11-10', time: '2pm' })).toMatch(/time/i);
    expect(marketingScheduleProblem({ title: 'x', date: '2026-11-10', time: '14:30' })).toBeNull();
  });
});
