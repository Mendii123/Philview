import { describe, it, expect } from 'vitest';
import {
  PURCHASE_NOTE_MAX_LENGTH,
  PURCHASE_STEPS,
  PURCHASE_STEP_STATUSES,
  applyPurchaseStepEdits,
  emptyPurchaseSteps,
  newlyCompletedSteps,
  normalizePurchaseProgress,
  purchaseProgressId,
  purchaseProgressNotice,
  summarizePurchaseProgress,
  type PurchaseStepKey,
  type PurchaseStepStatus,
} from '@/lib/purchaseProgress';

describe('purchase progress contract (QA #22) — the same keys are pinned in Android PurchaseProgressTest', () => {
  it('has seven steps in this order', () => {
    expect(PURCHASE_STEPS.map((s) => s.key)).toEqual([
      'reservation',
      'contract',
      'down-payment',
      'financing',
      'construction',
      'turnover',
      'title',
    ]);
    expect(PURCHASE_STEP_STATUSES).toEqual(['pending', 'in-progress', 'done', 'not-applicable']);
  });

  it('keys a purchase the way a payment schedule does', () => {
    expect(purchaseProgressId('cust1', 'prop1')).toBe('cust1_prop1');
  });
});

describe('normalizePurchaseProgress', () => {
  it('fills every step, and reads anything unknown as "Not started", never "Done"', () => {
    const p = normalizePurchaseProgress('c_p', {
      customerId: 'c',
      propertyId: 'p',
      steps: { reservation: { status: 'done', updatedAt: '2026-10-01T00:00:00.000Z' }, contract: { status: 'DONE' }, title: 'nonsense' },
    });
    expect(Object.keys(p.steps)).toEqual(PURCHASE_STEPS.map((s) => s.key));
    expect(p.steps.reservation).toEqual({ status: 'done', updatedAt: '2026-10-01T00:00:00.000Z', note: null });
    expect(p.steps.contract.status).toBe('pending');
    expect(p.steps.title.status).toBe('pending');
    expect(normalizePurchaseProgress('x', undefined).customerId).toBe('');
  });
});

const steps = (map: Partial<Record<PurchaseStepKey, PurchaseStepStatus>>) => {
  const s = emptyPurchaseSteps();
  for (const [k, v] of Object.entries(map)) s[k as PurchaseStepKey] = { ...s[k as PurchaseStepKey], status: v as PurchaseStepStatus };
  return s;
};

describe('summarizePurchaseProgress', () => {
  it('counts only the steps that apply, and points at the first unfinished one', () => {
    const summary = summarizePurchaseProgress(steps({ reservation: 'done', contract: 'done', financing: 'not-applicable', 'down-payment': 'in-progress' }));
    expect(summary.done).toBe(2);
    expect(summary.applicable).toBe(6);
    expect(summary.current?.key).toBe('down-payment');
  });

  it('has no current step once everything that applies is done', () => {
    const all = steps(Object.fromEntries(PURCHASE_STEPS.map((s) => [s.key, 'done'])) as Record<PurchaseStepKey, PurchaseStepStatus>);
    expect(summarizePurchaseProgress(all).current).toBeNull();
  });
});

describe('saving edits', () => {
  it('stamps only changed steps and trims and caps the note', () => {
    const before = steps({ reservation: 'done' });
    before.reservation.updatedAt = 'OLD';
    const edits = Object.fromEntries(PURCHASE_STEPS.map((s) => [s.key, { status: before[s.key].status, note: '' }])) as Record<
      PurchaseStepKey,
      { status: PurchaseStepStatus; note: string }
    >;
    edits.contract = { status: 'done', note: `  ${'x'.repeat(300)}  ` };
    const after = applyPurchaseStepEdits(before, edits, 'NOW');
    expect(after.reservation.updatedAt).toBe('OLD');
    expect(after.contract.updatedAt).toBe('NOW');
    expect(after.contract.note).toHaveLength(PURCHASE_NOTE_MAX_LENGTH);
    expect(after.turnover).toEqual({ status: 'pending', note: null, updatedAt: null });
  });

  it('tells the customer only about steps that became done in this save', () => {
    const before = steps({ reservation: 'done', contract: 'in-progress' });
    const after = steps({ reservation: 'done', contract: 'done', 'down-payment': 'done', turnover: 'in-progress' });
    const completed = newlyCompletedSteps(before, after);
    expect(completed.map((s) => s.key)).toEqual(['contract', 'down-payment']);
    expect(purchaseProgressNotice('Le Top House', completed)).toEqual({
      title: 'Purchase progress updated',
      message: 'Le Top House: Contract to Sell signed, Down payment complete are now done. See My Properties for details.',
    });
    expect(purchaseProgressNotice('Le Top House', [])).toBeNull();
  });
});
