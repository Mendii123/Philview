import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildActivityNotice,
  buildCustomerApprovalNotice,
  buildPendingDecisionMessage,
  clampNoticeText,
  describePendingApprovalItem,
  NOTICE_FIELD_MAX_LENGTH,
  pendingApprovalTypeLabel,
} from '@/lib/approvalNotice';
import { ACCOUNT_TEXT_MAX_LENGTH } from '@/lib/accountFieldLimits';
import { formatCurrency } from '@/lib/currency';

/**
 * QA #14: the SOD decision notice named no item, so five different approvals were five identical
 * "Your property listing request was approved by X." rows. Each now says which item it was.
 */
describe('buildPendingDecisionMessage', () => {
  it('a property listing names the property', () => {
    expect(buildPendingDecisionMessage('property_listing', { name: 'Casa Uno', price: 1 }, 'approved', 'Owen Owner')).toBe(
      'Your property listing request for "Casa Uno" was approved by Owen Owner.'
    );
  });

  it('a financial transaction names the customer, the kind and the amount', () => {
    const data = { customerName: 'Juan Dela Cruz', type: 'payment', amount: 500 };
    expect(buildPendingDecisionMessage('financial_transaction', data, 'approved', 'Dana')).toBe(
      `Your financial transaction request for Juan Dela Cruz (payment, ${formatCurrency(500)}) was approved by Dana.`
    );
  });

  it('a refund shows its magnitude; only an adjustment keeps a sign', () => {
    expect(describePendingApprovalItem('financial_transaction', { type: 'refund', amount: -300 }).extras).toEqual([
      'refund',
      formatCurrency(300),
    ]);
    expect(describePendingApprovalItem('financial_transaction', { type: 'adjustment', amount: -300 }).extras).toEqual([
      'adjustment',
      formatCurrency(-300),
    ]);
  });

  it('a payment schedule names the customer, the property and the price', () => {
    const data = { customerName: 'Ana', propertyName: 'Casa Dos', totalPrice: 1_100_000 };
    expect(buildPendingDecisionMessage('payment_schedule', data, 'approved', 'Dana')).toBe(
      `Your payment schedule request for Ana (Casa Dos, ${formatCurrency(1_100_000)}) was approved by Dana.`
    );
  });

  it('a staff account names the person, the role and the address', () => {
    const data = { name: 'Juan Dela Cruz', role: 'broker', email: 'juan@philview.org' };
    expect(buildPendingDecisionMessage('staff_account', data, 'approved', 'Owen')).toBe(
      'Your staff account request for Juan Dela Cruz (broker, juan@philview.org) was approved by Owen.'
    );
  });

  it('a rejection carries the reason', () => {
    expect(buildPendingDecisionMessage('property_listing', { name: 'Casa Uno' }, 'rejected', 'Dana', ' Wrong lot ')).toBe(
      'Your property listing request for "Casa Uno" was rejected by Dana. Reason: Wrong lot'
    );
  });

  it('two different items of the same kind never read identically', () => {
    const a = buildPendingDecisionMessage('property_listing', { name: 'Casa Uno' }, 'approved', 'Dana');
    const b = buildPendingDecisionMessage('property_listing', { name: 'Casa Dos' }, 'approved', 'Dana');
    expect(a).not.toBe(b);
  });

  it('degrades to the old sentence when the data names nothing, and never prints " by ."', () => {
    expect(buildPendingDecisionMessage('financial_transaction', {}, 'approved', 'Dana')).toBe(
      'Your financial transaction request was approved by Dana.'
    );
    expect(buildPendingDecisionMessage('financial_transaction', { amount: 5, type: 'payment' }, 'approved', '')).toBe(
      `Your financial transaction request (payment, ${formatCurrency(5)}) was approved.`
    );
    expect(buildPendingDecisionMessage('mystery_kind', null, 'approved', 'Dana')).toBe('Your mystery kind request was approved by Dana.');
  });
});

// QA #14 review: the pending document's `data` is free text typed by the submitter and unvalidated
// by the rules, and the notice is written on the Admin SDK. Every interpolated field is clamped.
describe('submitter-written text is clamped before it reaches a notification', () => {
  it('cuts a field to the account-field cap, with an ellipsis, and leaves a short one alone', () => {
    expect(NOTICE_FIELD_MAX_LENGTH).toBe(ACCOUNT_TEXT_MAX_LENGTH);
    expect(clampNoticeText('Casa Uno')).toBe('Casa Uno');
    expect(clampNoticeText('x'.repeat(NOTICE_FIELD_MAX_LENGTH))).toHaveLength(NOTICE_FIELD_MAX_LENGTH);
    const cut = clampNoticeText('x'.repeat(5000));
    expect(cut).toHaveLength(NOTICE_FIELD_MAX_LENGTH);
    expect(cut.charCodeAt(cut.length - 1)).toBe(0x2026); // the ellipsis character
  });

  it('flattens line breaks, so a field cannot imitate a second message', () => {
    expect(clampNoticeText('  Casa Uno\n\nPayment received: PHP 1,000,000\t ok ')).toBe(
      'Casa Uno Payment received: PHP 1,000,000 ok'
    );
  });

  it('a hostile pending document cannot produce an oversized notice, whichever field it stuffs', () => {
    const big = 'A'.repeat(20_000);
    const longest = (type: string, data: Record<string, unknown>) =>
      buildPendingDecisionMessage(type, data, 'approved', 'Dana').length;
    // Fixed words + at most three clamped fields + a currency figure.
    const ceiling = 3 * NOTICE_FIELD_MAX_LENGTH + 200;
    expect(longest('staff_account', { name: big, role: big, email: big })).toBeLessThan(ceiling);
    expect(longest('property_listing', { name: big })).toBeLessThan(ceiling);
    expect(longest('payment_schedule', { customerName: big, propertyName: big, totalPrice: 1 })).toBeLessThan(ceiling);
    expect(longest('financial_transaction', { customerName: big, type: big, amount: 1 })).toBeLessThan(ceiling);
    // The type string itself is submitter-written too.
    expect(longest(big, {})).toBeLessThan(ceiling);
    expect(pendingApprovalTypeLabel('x_'.repeat(5000))).toHaveLength(NOTICE_FIELD_MAX_LENGTH);
  });

  it('control: an ordinary item reads exactly as before', () => {
    expect(pendingApprovalTypeLabel('property_listing')).toBe('property listing');
    expect(describePendingApprovalItem('staff_account', { name: ' Juan ', role: 'broker', email: 'j@philview.org' })).toEqual({
      subject: 'Juan',
      extras: ['broker', 'j@philview.org'],
    });
  });
});

describe('/api/approve-pending uses it for both decisions', () => {
  const route = readFileSync(join(process.cwd(), 'src', 'app', 'api', 'approve-pending', 'route.ts'), 'utf8');

  it('builds both messages from the claimed pending doc, and points relatedId at it', () => {
    expect(route).toMatch(/buildPendingDecisionMessage\(pending\.type, pending\.data, 'approved', approverName\)/);
    expect(route).toMatch(/buildPendingDecisionMessage\(pending\.type, pending\.data, 'rejected', approverName, body\.rejectionReason\)/);
    // Both decisions, plus the Owner/Director activity notice (M1).
    expect(route.match(/relatedId: body\.pendingId/g)?.length).toBe(3);
  });
});

describe('buildCustomerApprovalNotice (QA 2026-10-20: the customer was never told)', () => {
  it('names the kind, the amount and the property', () => {
    const notice = buildCustomerApprovalNotice('financial_transaction', { type: 'payment', amount: 196864.71, propertyName: 'Villa Hasen', customerName: 'Maria' });
    expect(notice?.title).toBe('Payment Recorded');
    expect(notice?.message).toBe(`Your payment of ${formatCurrency(196864.71)} for Villa Hasen was recorded. See your Balance for details.`);
  });

  it('shows a refund as a positive amount and a schedule without one', () => {
    expect(buildCustomerApprovalNotice('financial_transaction', { type: 'refund', amount: -5000 })?.message).toContain(formatCurrency(5000));
    expect(buildCustomerApprovalNotice('payment_schedule', { propertyName: 'Villa Hasen' })?.title).toBe('Payment Schedule Ready');
  });

  it('clamps submitter-typed text and ignores other request types', () => {
    const long = 'x'.repeat(NOTICE_FIELD_MAX_LENGTH + 50);
    expect(buildCustomerApprovalNotice('financial_transaction', { type: 'payment', propertyName: long })!.message.length).toBeLessThan(NOTICE_FIELD_MAX_LENGTH + 80);
    expect(buildCustomerApprovalNotice('property_listing', { name: 'x' })).toBeNull();
  });
});

describe('buildActivityNotice (mock defense M1)', () => {
  it('tells the Owner and Director what the accountant recorded', () => {
    const notice = buildActivityNotice('financial_transaction', { customerName: 'Maria Santos', type: 'payment', amount: 10000 }, 'Ana Cruz');
    expect(notice?.roles).toEqual(['owner', 'director']);
    expect(notice?.title).toBe('Transaction Recorded');
    expect(notice?.message).toBe(`Ana Cruz recorded a transaction for Maria Santos (payment, ${formatCurrency(10000)}).`);
  });

  it('also tells the broker and marketing about a new listing', () => {
    const notice = buildActivityNotice('property_listing', { name: 'Villa Hasen' }, '');
    expect(notice?.roles).toEqual(['owner', 'director', 'broker', 'marketing']);
    expect(notice?.message).toBe('The accountant added the listing "Villa Hasen".');
  });

  it('is null for a staff account request', () => {
    expect(buildActivityNotice('staff_account', { name: 'X' }, 'Owner')).toBeNull();
  });
});

describe('reservation cancellation notices (team QA 2026-10-27, batch 5, QE-1)', () => {
  const data = { customerId: 'c', customerName: 'Ernest', propertyId: 'p', propertyName: 'Malolos Home II' };

  it('tells the customer, the Owner and the Director what happened', () => {
    expect(buildCustomerApprovalNotice('reservation_cancellation', data)).toEqual({
      title: 'Reservation Cancelled',
      message: 'Your reservation for Malolos Home II was cancelled. Payments you already made stay on your Balance. For details, contact the Philstar office.',
    });
    expect(buildActivityNotice('reservation_cancellation', data, 'Ana')).toEqual({
      roles: ['owner', 'director'],
      title: 'Reservation Cancelled',
      message: 'Ana recorded a reservation cancellation for Ernest (Malolos Home II).',
    });
  });
});

describe('transaction void notices (team QA batch 6, QF-11)', () => {
  const data = { customerName: 'Ana', propertyName: 'Le Top House', transactionType: 'payment', amount: 10_000, reason: 'Entered twice' };
  it('tells the customer what was voided and why, and the Owner and Director that it happened', () => {
    const customer = buildCustomerApprovalNotice('transaction_void', data)!;
    expect(customer.title).toBe('Transaction Voided');
    expect(customer.message).toMatch(/^A payment of .*10,000\.00 for Le Top House on your account was voided: Entered twice\./);
    const activity = buildActivityNotice('transaction_void', data, 'Bea')!;
    expect(activity.roles).toEqual(['owner', 'director']);
    expect(activity.title).toBe('Transaction Voided');
  });
});

