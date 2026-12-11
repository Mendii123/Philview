import { vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'col-ref'),
  doc: vi.fn(() => ({ id: 'new-quotation-id' })),
  serverTimestamp: vi.fn(() => 'SERVER_TS'),
  setDoc: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/firebaseClient', () => ({
  db: {},
  auth: { currentUser: { getIdToken: vi.fn().mockResolvedValue('mock-id-token') } },
}));

vi.mock('@/lib/notifications', () => ({
  createNotificationsForUids: vi.fn().mockResolvedValue(undefined),
}));

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  isQuotationExpired,
  canRespondToQuotation,
  buildScheduleInputFromQuotation,
  mapQuotationDoc,
  createQuotation,
  respondToQuotation,
  type QuotationRecord,
} from '@/lib/quotations';
import { calculateAmortizationTotals } from '@/lib/financial';

const baseQuotation: QuotationRecord = {
  id: 'q1',
  customerId: 'cust-1',
  propertyId: 'prop-1',
  propertyName: 'Malolos Heights Unit A',
  totalPrice: 1_000_000,
  downPaymentPercentage: 20,
  downPayment: 200_000,
  loanAmount: 800_000,
  interestRate: 6,
  termMonths: 24,
  estimatedMonthlyAmortization: 35_507.5,
  estimatedTotalInterest: 52_180,
  estimatedTotalPayable: 852_180,
  status: 'sent',
  validUntil: new Date('2026-08-04T00:00:00Z'),
  convertedToScheduleId: null,
  respondedAt: null,
};

describe('isQuotationExpired', () => {
  it('returns false before validUntil', () => {
    expect(isQuotationExpired(baseQuotation, new Date('2026-08-01T00:00:00Z'))).toBe(false);
  });

  it('returns true after validUntil', () => {
    expect(isQuotationExpired(baseQuotation, new Date('2026-08-05T00:00:00Z'))).toBe(true);
  });

  it('returns false for a non-"sent" status even if validUntil has passed', () => {
    const accepted = { ...baseQuotation, status: 'accepted' as const };
    expect(isQuotationExpired(accepted, new Date('2026-08-05T00:00:00Z'))).toBe(false);
  });
});

describe('canRespondToQuotation', () => {
  it('allows responding while sent and unexpired', () => {
    expect(canRespondToQuotation(baseQuotation, new Date('2026-08-01T00:00:00Z'))).toEqual({ ok: true });
  });

  it('rejects when already responded to', () => {
    const declined = { ...baseQuotation, status: 'declined' as const };
    const result = canRespondToQuotation(declined, new Date('2026-08-01T00:00:00Z'));
    expect(result).toEqual({ ok: false, reason: 'This quotation has already been responded to.' });
  });

  it('rejects when expired', () => {
    const result = canRespondToQuotation(baseQuotation, new Date('2026-08-05T00:00:00Z'));
    expect(result).toEqual({ ok: false, reason: 'This quotation has expired.' });
  });
});

describe('buildScheduleInputFromQuotation', () => {
  it('maps quotation fields into schedule-form-shaped strings', () => {
    const result = buildScheduleInputFromQuotation(baseQuotation);
    expect(result.clientId).toBe('cust-1');
    expect(result.propertyId).toBe('prop-1');
    expect(result.downPaymentAmount).toBe(String(baseQuotation.downPayment));
    expect(result.interestRate).toBe('6');
    expect(result.termMonths).toBe('24');
    expect(result.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('mapQuotationDoc', () => {
  it('maps all fields from Firestore data', () => {
    const snap = {
      id: 'q2',
      data: () => ({
        customerId: 'cust-2',
        customerName: 'Jane Dela Cruz',
        propertyId: 'prop-2',
        propertyName: 'Malolos Heights Unit B',
        totalPrice: 2_000_000,
        downPaymentPercentage: 15,
        downPayment: 300_000,
        loanAmount: 1_700_000,
        interestRate: 5.5,
        termMonths: 60,
        estimatedMonthlyAmortization: 32_500,
        estimatedTotalInterest: 250_000,
        estimatedTotalPayable: 1_950_000,
        status: 'accepted',
        validUntil: { toDate: () => new Date('2026-09-01T00:00:00Z') },
        convertedToScheduleId: 'sched-9',
        createdBy: 'acct-1',
      }),
    };
    const result = mapQuotationDoc(snap);
    expect(result.id).toBe('q2');
    expect(result.customerId).toBe('cust-2');
    expect(result.status).toBe('accepted');
    expect(result.validUntil).toEqual(new Date('2026-09-01T00:00:00Z'));
    expect(result.convertedToScheduleId).toBe('sched-9');
  });

  it('defaults status to "sent" and convertedToScheduleId to null when absent', () => {
    const snap = { id: 'q3', data: () => ({ customerId: 'cust-3', propertyId: 'prop-3' }) };
    const result = mapQuotationDoc(snap);
    expect(result.status).toBe('sent');
    expect(result.convertedToScheduleId).toBeNull();
  });
});

describe('createQuotation — validation', () => {
  const base = {
    customerId: 'c1',
    propertyId: 'p1',
    totalPrice: 500_000,
    downPaymentPercentage: 20,
    interestRate: 6,
    termMonths: 60,
  };

  it('throws when customerId is empty', async () => {
    await expect(createQuotation({ ...base, customerId: '' })).rejects.toThrow('Customer is required.');
  });

  it('throws when propertyId is empty', async () => {
    await expect(createQuotation({ ...base, propertyId: '' })).rejects.toThrow('Property is required.');
  });

  it('throws when totalPrice is zero', async () => {
    await expect(createQuotation({ ...base, totalPrice: 0 })).rejects.toThrow('Total price must be a positive number.');
  });

  it('throws when downPaymentPercentage exceeds 100', async () => {
    await expect(createQuotation({ ...base, downPaymentPercentage: 101 })).rejects.toThrow(
      'Down payment percentage must be between 0 and 100.'
    );
  });

  it('throws when interestRate is negative', async () => {
    await expect(createQuotation({ ...base, interestRate: -1 })).rejects.toThrow('Interest rate must be zero or higher.');
  });

  it('throws when termMonths is zero', async () => {
    await expect(createQuotation({ ...base, termMonths: 0 })).rejects.toThrow('Term must be greater than zero.');
  });
});

describe('createQuotation — computed fields', () => {
  beforeEach(() => vi.clearAllMocks());

  it('computes downPayment, loanAmount, and estimate fields and writes them', async () => {
    const { setDoc } = await import('firebase/firestore');
    await createQuotation({
      customerId: 'c1',
      propertyId: 'p1',
      totalPrice: 1_000_000,
      downPaymentPercentage: 20,
      interestRate: 6,
      termMonths: 24,
    });

    expect(setDoc).toHaveBeenCalledOnce();
    const [, payload] = vi.mocked(setDoc).mock.calls[0] as unknown as [unknown, Record<string, unknown>];
    expect(payload.downPayment).toBe(200_000);
    expect(payload.loanAmount).toBe(800_000);
    expect(payload.status).toBe('sent');
    expect(payload.convertedToScheduleId).toBeNull();
    expect(payload.estimatedMonthlyAmortization).toBeGreaterThan(0);
    expect(payload.estimatedTotalPayable).toBeGreaterThan(payload.loanAmount as number);
  });

  it('estimates the same total the payment schedule will carry, not monthly x term', async () => {
    const { setDoc } = await import('firebase/firestore');
    // The demo client's Villa Hasen loan: 60 x 196,864.71 is 11,811,882.60, the schedule is .59.
    await createQuotation({
      customerId: 'c1',
      propertyId: 'p1',
      totalPrice: 13_040_000,
      downPaymentPercentage: 20,
      interestRate: 5,
      termMonths: 60,
    });
    const [, payload] = vi.mocked(setDoc).mock.calls[0] as unknown as [unknown, Record<string, number>];
    expect(payload.estimatedMonthlyAmortization).toBe(196_864.71);
    expect(payload.estimatedTotalPayable).toBe(11_811_882.59);
    expect(payload.estimatedTotalInterest).toBe(1_379_882.59);
    expect(calculateAmortizationTotals(10_432_000, 5, 60).totalPayable).toBe(payload.estimatedTotalPayable);
  });

  it('takes the down payment as an AMOUNT and works the percentage out (team QA 2026-10-27, QC-15)', async () => {
    const { setDoc } = await import('firebase/firestore');
    await createQuotation({
      customerId: 'c1',
      propertyId: 'p1',
      totalPrice: 13_040_000,
      downPaymentAmount: 2_608_000,
      interestRate: 5,
      termMonths: 60,
    });
    const [, payload] = vi.mocked(setDoc).mock.calls[0] as unknown as [unknown, Record<string, number>];
    expect(payload.downPayment).toBe(2_608_000);
    expect(payload.downPaymentPercentage).toBe(20);
    expect(payload.loanAmount).toBe(10_432_000);
    expect(payload.estimatedMonthlyAmortization).toBe(196_864.71);
  });

  it('refuses a down payment above the price', async () => {
    await expect(
      createQuotation({ customerId: 'c1', propertyId: 'p1', totalPrice: 100, downPaymentAmount: 101, interestRate: 5, termMonths: 12 }),
    ).rejects.toThrow('Down payment must be from zero up to the property price.');
  });

  it('notifies the customer via createNotificationsForUids', async () => {
    const { createNotificationsForUids } = await import('@/lib/notifications');
    await createQuotation({
      customerId: 'cust-7',
      propertyId: 'p1',
      totalPrice: 1_000_000,
      downPaymentPercentage: 20,
      interestRate: 6,
      termMonths: 24,
    });

    expect(createNotificationsForUids).toHaveBeenCalledWith(
      ['cust-7'],
      expect.objectContaining({ type: 'financial' })
    );
  });
});

describe('respondToQuotation', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('POSTs idToken, quotationId, and status to /api/respond-quotation', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });

    await respondToQuotation('q1', 'accepted');

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/respond-quotation');
    expect(opts.method).toBe('POST');
    const body = JSON.parse(opts.body as string) as { idToken: string; quotationId: string; status: string };
    expect(body.idToken).toBe('mock-id-token');
    expect(body.quotationId).toBe('q1');
    expect(body.status).toBe('accepted');
  });

  it('throws "Not authenticated." when there is no idToken', async () => {
    const { auth } = await import('@/lib/firebaseClient');
    (auth.currentUser!.getIdToken as ReturnType<typeof vi.fn>).mockResolvedValueOnce(undefined);

    await expect(respondToQuotation('q1', 'declined')).rejects.toThrow('Not authenticated.');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('throws the server error message when the response is not ok', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'This quotation has expired.' }),
    });

    await expect(respondToQuotation('q1', 'accepted')).rejects.toThrow('This quotation has expired.');
  });

  it('throws a fallback message when the error response has no error field', async () => {
    mockFetch.mockResolvedValue({ ok: false, json: async () => ({}) });

    await expect(respondToQuotation('q1', 'accepted')).rejects.toThrow('Failed to respond to quotation.');
  });

  it('does not write to Firestore directly (no setDoc call)', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const { setDoc } = await import('firebase/firestore');
    vi.mocked(setDoc).mockClear();

    await respondToQuotation('q1', 'accepted');

    expect(setDoc).not.toHaveBeenCalled();
  });
});
