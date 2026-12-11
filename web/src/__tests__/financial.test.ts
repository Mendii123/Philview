import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  query: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
}));

vi.mock('@/lib/firebaseClient', () => ({ db: {} }));

import type {
  CollectionReference,
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  Firestore,
  QueryDocumentSnapshot,
  QuerySnapshot,
  Transaction,
} from 'firebase/firestore';
import { collection, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import {
  calculateMonthlyAmortization,
  createFinancialTransaction,
  createPaymentSchedule,
  generateTransactionReferenceNumber,
  mapAccountBalanceDoc,
  mapFinancialTransactionDoc,
  mapPaymentScheduleDoc,
  recalculatePaymentScheduleRecord,
} from '@/lib/financial';

type DocSnap = Pick<DocumentSnapshot<DocumentData>, 'id' | 'data'>;
type QuerySnap = Pick<QueryDocumentSnapshot<DocumentData>, 'id' | 'data'>;

const makeDocSnap = (id: string, data: DocumentData | undefined): DocSnap => ({
  id,
  data: () => data,
});

const makeQuerySnap = (id: string, data: DocumentData): QuerySnap => ({
  id,
  data: () => data,
});

describe('generateTransactionReferenceNumber', () => {
  it('matches TXN-YYYYMMDD-XXXXX pattern', () => {
    const ref = generateTransactionReferenceNumber();
    expect(ref).toMatch(/^TXN-\d{8}-[A-Z0-9]{5}$/);
  });

  it('includes today’s date', () => {
    const now = new Date();
    const datePart =
      now.getFullYear().toString() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0');
    expect(generateTransactionReferenceNumber()).toContain(`TXN-${datePart}-`);
  });

  it('generates unique values across calls', () => {
    const refs = new Set(Array.from({ length: 20 }, () => generateTransactionReferenceNumber()));
    expect(refs.size).toBeGreaterThan(15);
  });
});

describe('mapAccountBalanceDoc', () => {
  it('returns defaults when data() is undefined', () => {
    const result = mapAccountBalanceDoc(makeDocSnap('cust1', undefined));
    expect(result.customerId).toBe('cust1');
    expect(result.availableBalance).toBe(0);
    expect(result.reservedAmount).toBe(0);
    expect(result.totalPaid).toBe(0);
    expect(result.totalDue).toBe(0);
    expect(result.monthlyDue).toBe(0);
    expect(result.nextPaymentDate).toBeNull();
    expect(result.paymentScheduleId).toBeNull();
  });

  it('maps all fields from Firestore data', () => {
    const snap = makeDocSnap('cust2', {
      availableBalance: 50000,
      reservedAmount: 10000,
      totalPaid: 40000,
      totalDue: 200000,
      monthlyDue: 15000,
      nextPaymentDate: null,
      paymentScheduleId: 'sched-abc',
    });
    const result = mapAccountBalanceDoc(snap);
    expect(result.customerId).toBe('cust2');
    expect(result.availableBalance).toBe(50000);
    expect(result.reservedAmount).toBe(10000);
    expect(result.totalPaid).toBe(40000);
    expect(result.totalDue).toBe(200000);
    expect(result.monthlyDue).toBe(15000);
    expect(result.paymentScheduleId).toBe('sched-abc');
  });

  it('coerces missing numeric fields to 0', () => {
    const result = mapAccountBalanceDoc(makeDocSnap('cust3', {}));
    expect(result.availableBalance).toBe(0);
    expect(result.reservedAmount).toBe(0);
    expect(result.monthlyDue).toBe(0);
  });
});

describe('mapFinancialTransactionDoc', () => {
  it('maps all standard fields', () => {
    const snap = makeQuerySnap('txn1', {
      customerId: 'cust1',
      type: 'payment',
      amount: 15000,
      description: 'Monthly payment',
      status: 'completed',
      balanceBefore: 50000,
      balanceAfter: 35000,
      recordedDate: '2024-01-15',
    });
    const result = mapFinancialTransactionDoc(snap);
    expect(result.id).toBe('txn1');
    expect(result.customerId).toBe('cust1');
    expect(result.type).toBe('payment');
    expect(result.amount).toBe(15000);
    expect(result.description).toBe('Monthly payment');
    expect(result.status).toBe('completed');
    expect(result.balanceBefore).toBe(50000);
    expect(result.balanceAfter).toBe(35000);
    expect(result.recordedDate).toBe('2024-01-15');
  });

  it('defaults type to "payment" when missing', () => {
    const result = mapFinancialTransactionDoc(makeQuerySnap('txn2', { customerId: 'c1' }));
    expect(result.type).toBe('payment');
  });

  it('defaults status to "completed" when missing', () => {
    const result = mapFinancialTransactionDoc(makeQuerySnap('txn3', { customerId: 'c1' }));
    expect(result.status).toBe('completed');
  });

  it('optional string fields are undefined when absent', () => {
    const result = mapFinancialTransactionDoc(makeQuerySnap('txn4', { customerId: 'c1' }));
    expect(result.customerName).toBeUndefined();
    expect(result.propertyId).toBeUndefined();
    expect(result.referenceNumber).toBeUndefined();
  });
});

describe('mapPaymentScheduleDoc', () => {
  it('maps top-level fields correctly', () => {
    const startDate = new Date('2024-01-01');
    const endDate = new Date('2034-01-01');
    const snap = makeQuerySnap('sched1', {
      customerId: 'cust1',
      propertyId: 'prop1',
      totalPrice: 1_000_000,
      downPayment: 200_000,
      downPaymentPercentage: 20,
      loanAmount: 800_000,
      interestRate: 7,
      termMonths: 120,
      monthlyAmortization: 9289.87,
      totalInterest: 314_784,
      totalAmountPayable: 1_114_784,
      startDate,
      endDate,
      payments: [],
    });
    const result = mapPaymentScheduleDoc(snap);
    expect(result.id).toBe('sched1');
    expect(result.customerId).toBe('cust1');
    expect(result.propertyId).toBe('prop1');
    expect(result.totalPrice).toBe(1_000_000);
    expect(result.loanAmount).toBe(800_000);
    expect(result.interestRate).toBe(7);
    expect(result.payments).toHaveLength(0);
  });

  it('maps nested payment records', () => {
    const dueDate = new Date('2024-02-01');
    const snap = makeQuerySnap('sched2', {
      customerId: 'c1',
      propertyId: 'p1',
      payments: [
        {
          periodNumber: 1,
          dueDate,
          principal: 5623.2,
          interest: 4666.67,
          totalPayment: 10289.87,
          remainingBalance: 794376.8,
          status: 'pending',
          paidAmount: 0,
          paidDate: null,
        },
      ],
    });
    const result = mapPaymentScheduleDoc(snap);
    expect(result.payments).toHaveLength(1);
    expect(result.payments[0].periodNumber).toBe(1);
    expect(result.payments[0].principal).toBe(5623.2);
    expect(result.payments[0].status).toBe('pending');
  });

  it('defaults propertyType to "Property" when missing', () => {
    const result = mapPaymentScheduleDoc(makeQuerySnap('sched3', { customerId: 'c1', propertyId: 'p1' }));
    expect(result.propertyType).toBe('Property');
  });

  it('defaults payments to empty array when missing', () => {
    const result = mapPaymentScheduleDoc(makeQuerySnap('sched4', { customerId: 'c1', propertyId: 'p1' }));
    expect(result.payments).toEqual([]);
  });
});

describe('calculateMonthlyAmortization', () => {
  it('returns 0 when principal is zero or negative', () => {
    expect(calculateMonthlyAmortization(0, 5, 12)).toBe(0);
    expect(calculateMonthlyAmortization(-100, 5, 12)).toBe(0);
  });

  it('divides evenly when interest rate is 0', () => {
    expect(calculateMonthlyAmortization(120_000, 0, 12)).toBe(10_000);
  });

  it('computes a standard amortized monthly payment', () => {
    const result = calculateMonthlyAmortization(800_000, 6, 12);
    expect(result).toBeCloseTo(68_853.14, 2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// createFinancialTransaction
// ─────────────────────────────────────────────────────────────────────────────

describe('createFinancialTransaction — validation', () => {
  it('throws when customerId is empty', async () => {
    await expect(
      createFinancialTransaction({ customerId: '', description: 'Test', type: 'payment', amount: 1000 })
    ).rejects.toThrow('Customer is required.');
  });

  it('throws when description is blank', async () => {
    await expect(
      createFinancialTransaction({ customerId: 'c1', description: '   ', type: 'payment', amount: 1000 })
    ).rejects.toThrow('Description is required.');
  });

  it('throws when amount is zero', async () => {
    await expect(
      createFinancialTransaction({ customerId: 'c1', description: 'Test', type: 'payment', amount: 0 })
    ).rejects.toThrow('Amount must be a non-zero number.');
  });

  it('throws when amount is not finite', async () => {
    await expect(
      createFinancialTransaction({ customerId: 'c1', description: 'Test', type: 'payment', amount: NaN })
    ).rejects.toThrow('Amount must be a non-zero number.');
  });
});

describe('createFinancialTransaction — Firestore writes', () => {
  let mockTransactionSet: ReturnType<typeof vi.fn>;
  let mockTransactionGet: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockTransactionSet = vi.fn();
    mockTransactionGet = vi.fn();

    // doc() returns distinguishable refs in call order:
    // 1st = transactionRef, 2nd = userRef, 3rd = balanceRef
    vi.mocked(doc)
      .mockReturnValueOnce({ _ref: 'txn' } as unknown as DocumentReference<DocumentData>)
      .mockReturnValueOnce({ _ref: 'user' } as unknown as DocumentReference<DocumentData>)
      .mockReturnValueOnce({ _ref: 'balance' } as unknown as DocumentReference<DocumentData>);

    vi.mocked(collection).mockReturnValue({} as unknown as CollectionReference<DocumentData>);
    vi.mocked(serverTimestamp).mockReturnValue('TS' as unknown as ReturnType<typeof serverTimestamp>);
    vi.mocked(query).mockReturnValue({} as unknown as ReturnType<typeof query>);
    vi.mocked(where).mockReturnValue({} as unknown as ReturnType<typeof where>);

    // runTransaction executes the callback synchronously with a mock transaction object
    vi.mocked(runTransaction).mockImplementation(async (_db: Firestore, cb: (tx: Transaction) => unknown) => {
      return cb({ get: mockTransactionGet, set: mockTransactionSet } as unknown as Transaction);
    });

    // transaction.get: first call = user doc (exists), second = balance doc (missing)
    mockTransactionGet
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ credits: 0, debits: 0, available: 0 }),
      })
      .mockResolvedValueOnce({
        exists: () => false,
        data: () => undefined,
      });

    // syncCustomerPaymentSchedule → getDocs returns empty so it exits early
    vi.mocked(getDocs).mockResolvedValue({ empty: true, docs: [] } as unknown as QuerySnapshot<DocumentData>);
  });

  it('writes exactly three times inside the transaction', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Monthly payment',
      type: 'payment',
      amount: 5000,
    });
    expect(mockTransactionSet).toHaveBeenCalledTimes(3);
  });

  it('does not include a transactions array in the user document write', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Monthly payment',
      type: 'payment',
      amount: 5000,
    });

    // The user doc is the third set call (index 2)
    const userWrite = mockTransactionSet.mock.calls[2][1] as Record<string, unknown>;
    expect(userWrite).not.toHaveProperty('transactions');
  });

  it('writes credits, debits, and available to the user document', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Monthly payment',
      type: 'payment',
      amount: 5000,
    });

    const userWrite = mockTransactionSet.mock.calls[2][1] as Record<string, unknown>;
    expect(userWrite).toHaveProperty('credits');
    expect(userWrite).toHaveProperty('debits');
    expect(userWrite).toHaveProperty('available');
  });

  it('uses merge:true for the user document write', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Test',
      type: 'payment',
      amount: 1000,
    });

    const userWriteOptions = mockTransactionSet.mock.calls[2][2] as Record<string, unknown>;
    expect(userWriteOptions).toEqual({ merge: true });
  });

  it('credits increase by the payment amount for a payment type', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Test',
      type: 'payment',
      amount: 3000,
    });

    const userWrite = mockTransactionSet.mock.calls[2][1] as Record<string, unknown>;
    expect(userWrite.credits).toBe(3000);
    expect(userWrite.debits).toBe(0);
    expect(userWrite.available).toBe(3000);
  });

  it('applies a negative signed amount for a refund type', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Refund',
      type: 'refund',
      amount: 1000,
    });

    const userWrite = mockTransactionSet.mock.calls[2][1] as Record<string, unknown>;
    // refund is negative: available should decrease
    expect(userWrite.available).toBe(-1000);
  });

  it('reservation does not change availableBalance', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Reservation fee',
      type: 'reservation',
      amount: 5000,
    });

    const balanceWrite = mockTransactionSet.mock.calls[1][1] as Record<string, unknown>;
    expect(balanceWrite.availableBalance).toBe(0);
    expect(balanceWrite.reservedAmount).toBe(5000);
    expect(balanceWrite.totalPaid).toBe(0);
  });

  it('reservation does not change available in the user document', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Reservation fee',
      type: 'reservation',
      amount: 5000,
    });

    const userWrite = mockTransactionSet.mock.calls[2][1] as Record<string, unknown>;
    expect(userWrite.available).toBe(0);
  });

  it('negative adjustment decreases available and increases debits', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Correction',
      type: 'adjustment',
      amount: -1500,
    });

    const userWrite = mockTransactionSet.mock.calls[2][1] as Record<string, unknown>;
    expect(userWrite.available).toBe(-1500);
    expect(userWrite.debits).toBe(-1500);
    expect(userWrite.credits).toBe(0);
  });

  it('positive adjustment increases available and credits', async () => {
    await createFinancialTransaction({
      customerId: 'cust1',
      description: 'Correction',
      type: 'adjustment',
      amount: 2000,
    });

    const userWrite = mockTransactionSet.mock.calls[2][1] as Record<string, unknown>;
    expect(userWrite.available).toBe(2000);
    expect(userWrite.credits).toBe(2000);
    expect(userWrite.debits).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// createPaymentSchedule — validation
// ─────────────────────────────────────────────────────────────────────────────

describe('createPaymentSchedule — validation', () => {
  const base = {
    customerId: 'c1',
    propertyId: 'p1',
    totalPrice: 500_000,
    downPaymentPercentage: 20,
    interestRate: 6,
    termMonths: 120,
    startDate: '2024-01-01',
  };

  it('throws when customerId is empty', async () => {
    await expect(createPaymentSchedule({ ...base, customerId: '' })).rejects.toThrow('Customer is required.');
  });

  it('throws when propertyId is empty', async () => {
    await expect(createPaymentSchedule({ ...base, propertyId: '' })).rejects.toThrow('Property is required.');
  });

  it('throws when totalPrice is zero', async () => {
    await expect(createPaymentSchedule({ ...base, totalPrice: 0 })).rejects.toThrow('Total price must be a positive number.');
  });

  it('throws when totalPrice is negative', async () => {
    await expect(createPaymentSchedule({ ...base, totalPrice: -1 })).rejects.toThrow('Total price must be a positive number.');
  });

  it('throws when startDate is invalid', async () => {
    await expect(createPaymentSchedule({ ...base, startDate: 'not-a-date' })).rejects.toThrow('Start date is invalid.');
  });

  it('throws when termMonths is zero', async () => {
    await expect(createPaymentSchedule({ ...base, termMonths: 0 })).rejects.toThrow('Term must be greater than zero.');
  });

  it('throws when downPaymentPercentage exceeds 100', async () => {
    await expect(createPaymentSchedule({ ...base, downPaymentPercentage: 101 })).rejects.toThrow('Down payment percentage must be between 0 and 100.');
  });

  it('throws when interestRate is negative', async () => {
    await expect(createPaymentSchedule({ ...base, interestRate: -1 })).rejects.toThrow('Interest rate must be zero or higher.');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// recalculatePaymentScheduleRecord
// ─────────────────────────────────────────────────────────────────────────────

describe('recalculatePaymentScheduleRecord', () => {
  const scheduleData = {
    customerId: 'cust1',
    propertyId: 'prop1',
    totalPrice: 800_000,
    downPayment: 0,
    downPaymentPercentage: 0,
    loanAmount: 800_000,
    interestRate: 6,
    termMonths: 12,
    monthlyAmortization: 68_960,
    totalInterest: 27_520,
    totalAmountPayable: 827_520,
    startDate: new Date('2024-01-01'),
    endDate: new Date('2025-01-01'),
    amountAlreadyPaid: 0,
    originalPropertyPrice: 800_000,
    payments: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(doc).mockReturnValue({ _ref: 'sched' } as unknown as DocumentReference<DocumentData>);
    vi.mocked(serverTimestamp).mockReturnValue('TS' as unknown as ReturnType<typeof serverTimestamp>);
    vi.mocked(collection).mockReturnValue({} as unknown as CollectionReference<DocumentData>);
    vi.mocked(query).mockReturnValue({} as unknown as ReturnType<typeof query>);
    vi.mocked(where).mockReturnValue({} as unknown as ReturnType<typeof where>);

    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      id: 'sched1',
      data: () => scheduleData,
    } as unknown as DocumentSnapshot<DocumentData>);

    vi.mocked(updateDoc).mockResolvedValue(undefined);
    vi.mocked(setDoc).mockResolvedValue(undefined);
    vi.mocked(getDocs).mockResolvedValue({ empty: true, docs: [] } as unknown as QuerySnapshot<DocumentData>);
  });

  it('throws when schedule is not found', async () => {
    vi.mocked(getDoc).mockResolvedValueOnce({
      exists: () => false,
      data: () => undefined,
    } as unknown as DocumentSnapshot<DocumentData>);

    await expect(recalculatePaymentScheduleRecord({ scheduleId: 'missing' })).rejects.toThrow('Payment schedule not found.');
  });

  it('calls updateDoc with the new term and interest rate', async () => {
    await recalculatePaymentScheduleRecord({ scheduleId: 'sched1', interestRate: 7, termMonths: 24 });

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(updateDoc).mock.calls[0][1] as unknown as Record<string, unknown>;
    expect(payload.termMonths).toBe(24);
    expect(payload.interestRate).toBe(7);
  });

  it('generates the correct number of payment periods', async () => {
    await recalculatePaymentScheduleRecord({ scheduleId: 'sched1', termMonths: 24 });

    const payload = vi.mocked(updateDoc).mock.calls[0][1] as unknown as Record<string, unknown>;
    expect(Array.isArray(payload.payments)).toBe(true);
    expect((payload.payments as unknown[]).length).toBe(24);
  });

  it('preserves the original interest rate when not provided', async () => {
    await recalculatePaymentScheduleRecord({ scheduleId: 'sched1', termMonths: 6 });

    const payload = vi.mocked(updateDoc).mock.calls[0][1] as unknown as Record<string, unknown>;
    expect(payload.interestRate).toBe(6);
    expect((payload.payments as unknown[]).length).toBe(6);
  });

  it('generates zero-interest payments when rate is 0', async () => {
    await recalculatePaymentScheduleRecord({ scheduleId: 'sched1', interestRate: 0, termMonths: 10 });

    const payload = vi.mocked(updateDoc).mock.calls[0][1] as unknown as Record<string, unknown>;
    const payments = payload.payments as Array<{ interest: number }>;
    expect(payments.every((p) => p.interest === 0)).toBe(true);
    expect(payload.monthlyAmortization).toBeCloseTo(80_000, 1);
  });

  it('keeps the price when payments were made since: they are credited to periods, not netted off again', async () => {
    vi.mocked(getDoc).mockResolvedValueOnce({
      exists: () => true,
      id: 'sched1',
      data: () => ({ ...scheduleData, amountAlreadyPaid: 68_960 }),
    } as unknown as DocumentSnapshot<DocumentData>);

    await recalculatePaymentScheduleRecord({ scheduleId: 'sched1' });

    const payload = vi.mocked(updateDoc).mock.calls[0][1] as unknown as Record<string, unknown>;
    expect(payload.totalPrice).toBe(800_000);
    expect(payload.loanAmount).toBe(800_000);
  });
});
