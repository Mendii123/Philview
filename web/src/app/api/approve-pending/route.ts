import { NextResponse } from 'next/server';
import { lotListingProblem } from '@/lib/propertyPricing';
import { isLotOnly } from '@/lib/propertyImages';
import { lotTotalPrice } from '@/lib/lotPricing';
import { secondFactorSatisfied } from '@/lib/staffSecondFactor';
import { buildActivityNotice, buildCustomerApprovalNotice, buildPendingDecisionMessage, buildTransferRecipientNotice, clampNoticeText } from '@/lib/approvalNotice';
import { notifyRolesServer } from '@/lib/serverNotify';
import { canDecidePendingApproval } from '@/lib/approvalScope';
import { emailCustomerNotice } from '@/lib/customerEmail';
import { pushToUids } from '@/lib/serverPush';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { PropertyListingData, ReservationCancellationData, ScheduleChangeData, StaffAccountData, TransactionVoidData } from '@/types/pendingApproval';
import type { StaffCredentials } from '@/lib/staffAccounts';
import type { MailForwardState } from '@/lib/staffMailForward';
import type { CredentialsMail } from '@/lib/staffWelcomeEmail';
import { createStaffAccount, validateStaffAccountInput } from '@/lib/staffAccountServer';
import type { CreateFinancialTransactionInput, CreatePaymentScheduleInput } from '@/lib/financial';
import { applyPaidAmountToSchedule, paidTowardPeriods } from '@/lib/scheduleReconciliation';
import { HOLDING_TRANSACTION_TYPES, isHoldingTransaction } from '@/lib/listingAccess';
import { otherHolderOf } from '@/lib/listingHolderServer';
import { describeHolder, howToFree, type ListingHolder } from '@/lib/listingHolder';
import { downPaymentPercent } from '@/lib/downPayment';
import { TRANSACTION_DESCRIPTION_MAX, transactionAmountProblem } from '@/lib/transactionInput';

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

class ApprovalValidationError extends Error {}

const roundCurrency = (v: number) => Math.round(v * 100) / 100;

function getSignedAmount(type: string, amount: number): number {
  const mag = Math.abs(amount);
  if (type === 'refund') return -mag;
  if (type === 'adjustment') return amount;
  return mag;
}

function calcMonthlyAmort(principal: number, annualRate: number, termMonths: number): number {
  if (principal <= 0) return 0;
  if (annualRate === 0) return principal / termMonths;
  const r = annualRate / 12 / 100;
  return principal * (r * Math.pow(1 + r, termMonths)) / (Math.pow(1 + r, termMonths) - 1);
}

function genPayments(principal: number, annualRate: number, termMonths: number, startDate: Date) {
  const monthly = roundCurrency(calcMonthlyAmort(principal, annualRate, termMonths));
  const r = annualRate / 12 / 100;
  const payments = [];
  let remaining = principal;
  let totalInterest = 0;
  for (let i = 1; i <= termMonths; i++) {
    const interest = roundCurrency(remaining * r);
    let principal_ = roundCurrency(monthly - interest);
    if (i === termMonths) principal_ = roundCurrency(remaining);
    remaining = roundCurrency(Math.max(0, remaining - principal_));
    totalInterest += interest;
    const dueDate = new Date(startDate);
    dueDate.setMonth(dueDate.getMonth() + i);
    payments.push({ periodNumber: i, dueDate, principal: principal_, interest, totalPayment: roundCurrency(principal_ + interest), remainingBalance: remaining, status: 'pending', paidAmount: 0, paidDate: null });
  }
  return { payments, monthlyPayment: monthly, totalInterest: roundCurrency(totalInterest), endDate: payments[payments.length - 1]?.dueDate ?? startDate };
}

/** Staff-facing (team QA 2026-10-27, QC-11): says WHO holds the house and what frees it, not just "another customer". */
function heldRefusal(holder: ListingHolder): string {
  return `That property is already taken. ${describeHolder(holder)} ${howToFree(holder)}`;
}

const TRANSACTION_TYPES: ReadonlyArray<string> = ['payment', 'reservation', 'refund', 'adjustment'];

async function execFinancialTransaction(db: FirebaseFirestore.Firestore, input: CreateFinancialTransactionInput, approvedBy: string, approvedByName: string): Promise<string> {
  if (!input.customerId) throw new ApprovalValidationError('Customer is required.');
  if (!input.description || !input.description.trim()) throw new ApprovalValidationError('Description is required.');
  if (input.description.length > TRANSACTION_DESCRIPTION_MAX) throw new ApprovalValidationError('Description is too long.');
  // Checked here, not trusted from the client: since 2026-10-21 nobody reviews the record before it runs.
  if (!TRANSACTION_TYPES.includes(input.type)) throw new ApprovalValidationError('Unknown transaction type.');
  const amountProblem = transactionAmountProblem(input.type, input.amount);
  if (amountProblem) throw new ApprovalValidationError(amountProblem);
  if (input.propertyId && HOLDING_TRANSACTION_TYPES.includes(input.type)) {
    const holder = await otherHolderOf(db, input.propertyId, input.customerId);
    if (holder) throw new ApprovalValidationError(heldRefusal(holder));
    // Team QA 2026-10-27 (batch 5, QE-3): a house marked Reserved or Sold that this customer does
    // not hold is closed too, even when no record names its holder (a status set by hand).
    const status = (await db.doc(`properties/${input.propertyId}`).get()).data()?.status;
    if (typeof status === 'string' && status !== 'Available' && !(await customerHolds(db, input.propertyId, input.customerId))) {
      throw new ApprovalValidationError(`That property is ${status}. Only the customer who holds it can be recorded on it.`);
    }
  }

  const signed = roundCurrency(getSignedAmount(input.type, input.amount));
  const txRef = db.collection('transactions').doc();
  const userRef = db.doc(`users/${input.customerId}`);
  const balRef = db.doc(`accountBalances/${input.customerId}`);
  const recordedDate = input.recordedDate?.trim() || new Date().toISOString().split('T')[0];

  await db.runTransaction(async (tx) => {
    const [userSnap, balSnap] = await Promise.all([tx.get(userRef), tx.get(balRef)]);
    if (!userSnap.exists) throw new Error('Customer not found');
    const ud = userSnap.data()!;
    if (ud.role !== 'client') throw new ApprovalValidationError('Transactions can only be recorded for a customer.');
    const bd = balSnap.exists ? balSnap.data()! : {};
    const avail = typeof bd.availableBalance === 'number' ? bd.availableBalance : (typeof ud.available === 'number' ? ud.available : 0);
    const reserved = typeof bd.reservedAmount === 'number' ? bd.reservedAmount : 0;
    const totalPaid = typeof bd.totalPaid === 'number' ? bd.totalPaid : 0;
    const credits = typeof ud.credits === 'number' ? ud.credits : 0;
    const debits = typeof ud.debits === 'number' ? ud.debits : 0;
    const isReservation = input.type === 'reservation';
    const delta = isReservation ? 0 : signed;
    const balBefore = roundCurrency(avail);
    const balAfter = roundCurrency(balBefore + delta);
    const creditsAfter = roundCurrency(credits + Math.max(signed, 0));
    const debitsAfter = roundCurrency(debits + Math.min(signed, 0));
    const totalPaidAfter = roundCurrency(Math.max(0, totalPaid + delta));
    const reservedAfter = roundCurrency(reserved + (isReservation ? signed : 0));

    tx.set(txRef, { customerId: input.customerId, customerName: input.customerName ?? ud.name ?? '', customerEmail: input.customerEmail ?? ud.email ?? '', propertyId: input.propertyId ?? null, propertyName: input.propertyName ?? null, type: input.type, amount: signed, description: input.description.trim(), paymentMethod: input.paymentMethod ?? 'not-specified', referenceNumber: input.referenceNumber ?? null, status: 'completed', recordedDate, createdAt: FieldValue.serverTimestamp(), processedAt: FieldValue.serverTimestamp(), processedBy: approvedBy, processedByName: approvedByName, balanceBefore: balBefore, balanceAfter: balAfter });
    tx.set(balRef, { customerId: input.customerId, availableBalance: balAfter, reservedAmount: reservedAfter, totalPaid: totalPaidAfter, totalDue: typeof bd.totalDue === 'number' ? bd.totalDue : 0, monthlyDue: typeof bd.monthlyDue === 'number' ? bd.monthlyDue : 0, nextPaymentDate: bd.nextPaymentDate ?? null, paymentScheduleId: bd.paymentScheduleId ?? null, lastUpdated: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(userRef, { credits: creditsAfter, debits: debitsAfter, available: balAfter }, { merge: true });
  });

  return txRef.id;
}

async function execPaymentSchedule(db: FirebaseFirestore.Firestore, input: CreatePaymentScheduleInput): Promise<string> {
  if (!input.customerId) throw new ApprovalValidationError('Customer is required.');
  const customer = await db.doc(`users/${input.customerId}`).get();
  if (!customer.exists || customer.data()?.role !== 'client') {
    throw new ApprovalValidationError('A payment schedule can only be created for a customer.');
  }
  if (!input.propertyId) throw new ApprovalValidationError('Property is required.');
  // Team QA 2026-10-25: a house another customer already holds cannot be scheduled again.
  const holder = await otherHolderOf(db, input.propertyId, input.customerId);
  if (holder) throw new ApprovalValidationError(heldRefusal(holder));
  // Team QA 2026-11-01 (QG-12): nor can the same customer get a second schedule for one house.
  const existing = await db.collection('paymentSchedules').where('propertyId', '==', input.propertyId).limit(1).get();
  if (!existing.empty) throw new ApprovalValidationError('This property already has a payment schedule.');
  if (!Number.isFinite(input.totalPrice) || input.totalPrice <= 0) {
    throw new ApprovalValidationError('Total price must be a positive number.');
  }
  // Team QA 2026-10-26: the accountant enters the down payment as an amount; the percentage follows.
  const downAmount = input.downPaymentAmount;
  if (downAmount !== undefined && downAmount !== null && (!Number.isFinite(downAmount) || downAmount < 0)) {
    throw new ApprovalValidationError('Down payment must be zero or more.');
  }
  if (downAmount == null && (!Number.isFinite(input.downPaymentPercentage) || input.downPaymentPercentage < 0 || input.downPaymentPercentage > 100)) {
    throw new ApprovalValidationError('Down payment percentage must be between 0 and 100.');
  }
  if (!Number.isFinite(input.interestRate) || input.interestRate < 0) {
    throw new ApprovalValidationError('Interest rate must be zero or higher.');
  }
  if (!Number.isFinite(input.termMonths) || input.termMonths <= 0) {
    throw new ApprovalValidationError('Term must be greater than zero.');
  }

  const startDate = new Date(input.startDate);
  if (Number.isNaN(startDate.getTime())) throw new ApprovalValidationError('Start date is invalid.');

  const txSnap = await db.collection('transactions').where('customerId', '==', input.customerId).get();
  const amountPaid = roundCurrency(txSnap.docs
    .filter((d) => d.data().status === 'completed' && d.data().propertyId === input.propertyId && !d.data().releasedAt)
    .reduce((s, d) => s + Number(d.data().amount ?? 0), 0));
  const remaining = roundCurrency(Math.max(0, input.totalPrice - amountPaid));
  if (remaining <= 0) throw new Error('Customer has already fully paid this property.');
  if (downAmount != null && downAmount > remaining) {
    throw new ApprovalValidationError('Down payment cannot be more than what is left to pay.');
  }
  const down = downAmount != null ? roundCurrency(downAmount) : roundCurrency(remaining * (input.downPaymentPercentage / 100));
  const downPct = downAmount != null ? (downPaymentPercent(down, remaining) ?? 0) : input.downPaymentPercentage;
  const loan = roundCurrency(remaining - down);
  const sched = genPayments(loan, input.interestRate, input.termMonths, startDate);
  const ref = db.collection('paymentSchedules').doc();
  await ref.set({ customerId: input.customerId, customerName: input.customerName ?? '', customerEmail: input.customerEmail ?? '', propertyId: input.propertyId, propertyName: input.propertyName ?? '', propertyType: input.propertyType ?? 'Property', totalPrice: remaining, downPayment: down, downPaymentPercentage: downPct, loanAmount: loan, interestRate: input.interestRate, termMonths: input.termMonths, monthlyAmortization: sched.monthlyPayment, totalInterest: sched.totalInterest, totalAmountPayable: roundCurrency(loan + sched.totalInterest), startDate, endDate: sched.endDate, payments: sched.payments, amountAlreadyPaid: amountPaid, originalPropertyPrice: roundCurrency(input.totalPrice), createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), createdBy: null, createdByName: null });
  return ref.id;
}

const SCHEDULE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Does this customer hold the house: a payment schedule, or a reservation/payment row not released? */
async function customerHolds(db: FirebaseFirestore.Firestore, propertyId: string, customerId: string): Promise<boolean> {
  const [schedules, transactions] = await Promise.all([
    db.collection('paymentSchedules').where('customerId', '==', customerId).get(),
    db.collection('transactions').where('customerId', '==', customerId).get(),
  ]);
  return (
    schedules.docs.some((d) => d.data().propertyId === propertyId) ||
    transactions.docs.some((d) => d.data().propertyId === propertyId && isHoldingTransaction(d.data()))
  );
}

/**
 * Cancel a reservation (team QA 2026-10-27, batch 5, QE-1): the customer's rows for a house with no
 * payment schedule are stamped `releasedAt`, the same "cancel, keep history" rule as Unlink
 * (`execScheduleCancellation`): they stay in the ledger, balances are untouched, and they no longer
 * hold the house. A house on a schedule is refused: Unlink is the tool there.
 */
async function execReservationCancellation(db: FirebaseFirestore.Firestore, input: ReservationCancellationData, actorUid: string, actorName: string): Promise<string> {
  if (typeof input.customerId !== 'string' || !SCHEDULE_ID.test(input.customerId)) throw new ApprovalValidationError('Invalid customer.');
  if (typeof input.propertyId !== 'string' || !SCHEDULE_ID.test(input.propertyId)) throw new ApprovalValidationError('Invalid property.');
  const [schedules, txSnap] = await Promise.all([
    db.collection('paymentSchedules').where('customerId', '==', input.customerId).get(),
    db.collection('transactions').where('customerId', '==', input.customerId).get(),
  ]);
  if (schedules.docs.some((d) => d.data().propertyId === input.propertyId)) {
    throw new ApprovalValidationError("This house has a payment schedule. Use Unlink on the customer's Linked Schedules instead.");
  }
  const houseTx = txSnap.docs.filter((d) => d.data().propertyId === input.propertyId && !d.data().releasedAt);
  if (!houseTx.some((d) => isHoldingTransaction(d.data()))) {
    throw new ApprovalValidationError('That customer has no reservation or payment on this house.');
  }
  const batch = db.batch();
  houseTx.forEach((d) => batch.update(d.ref, {
    releasedAt: FieldValue.serverTimestamp(),
    releasedReason: clampNoticeText(input.reason?.trim() || 'Reservation cancelled'),
    releasedBy: actorUid,
    releasedByName: actorName,
  }));
  await batch.commit();
  return input.propertyId;
}

/**
 * Team QA batch 6 (QF-11): void one completed transaction. Reverses exactly what
 * `execFinancialTransaction` added (available, reserved, total paid, credits, debits) in one
 * Firestore transaction, marks the row `voided` and stamps `releasedAt` so a reservation or payment
 * it gave no longer holds the house. The row stays in the ledger.
 */
/** The voided row's own values, which replace whatever the submitter wrote into the record. */
type VoidedRow = { transactionType: string; amount: number; propertyId: string | null; propertyName: string | null };

async function execTransactionVoid(db: FirebaseFirestore.Firestore, input: TransactionVoidData, actorUid: string, actorName: string): Promise<VoidedRow> {
  if (typeof input.transactionId !== 'string' || !SCHEDULE_ID.test(input.transactionId)) throw new ApprovalValidationError('Invalid transaction.');
  if (typeof input.customerId !== 'string' || !SCHEDULE_ID.test(input.customerId)) throw new ApprovalValidationError('Invalid customer.');
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (!reason) throw new ApprovalValidationError('A reason is required to void a transaction.');
  const txRef = db.doc(`transactions/${input.transactionId}`);
  const balRef = db.doc(`accountBalances/${input.customerId}`);
  const userRef = db.doc(`users/${input.customerId}`);
  return db.runTransaction(async (tx) => {
    const [rowSnap, balSnap, userSnap] = await Promise.all([tx.get(txRef), tx.get(balRef), tx.get(userRef)]);
    if (!rowSnap.exists) throw new ApprovalValidationError('That transaction no longer exists.');
    const row = rowSnap.data()!;
    if (row.customerId !== input.customerId) throw new ApprovalValidationError('That transaction belongs to another customer.');
    if (row.status !== 'completed') throw new ApprovalValidationError('Only a completed transaction can be voided.');
    const signed = typeof row.amount === 'number' ? row.amount : 0;
    const isReservation = row.type === 'reservation';
    const delta = isReservation ? 0 : signed;
    const bd = balSnap.exists ? balSnap.data()! : {};
    const ud = userSnap.exists ? userSnap.data()! : {};
    const avail = typeof bd.availableBalance === 'number' ? bd.availableBalance : (typeof ud.available === 'number' ? ud.available : 0);
    const balAfter = roundCurrency(avail - delta);
    tx.update(txRef, {
      status: 'voided',
      voidedAt: FieldValue.serverTimestamp(),
      voidedBy: actorUid,
      voidedByName: actorName,
      voidReason: clampNoticeText(reason),
      ...(row.releasedAt ? {} : { releasedAt: FieldValue.serverTimestamp(), releasedReason: 'Transaction voided' }),
    });
    tx.set(balRef, {
      customerId: input.customerId,
      availableBalance: balAfter,
      reservedAmount: roundCurrency((typeof bd.reservedAmount === 'number' ? bd.reservedAmount : 0) - (isReservation ? signed : 0)),
      totalPaid: roundCurrency(Math.max(0, (typeof bd.totalPaid === 'number' ? bd.totalPaid : 0) - delta)),
      lastUpdated: FieldValue.serverTimestamp(),
    }, { merge: true });
    if (userSnap.exists) {
      tx.set(userRef, {
        credits: roundCurrency((typeof ud.credits === 'number' ? ud.credits : 0) - Math.max(signed, 0)),
        debits: roundCurrency((typeof ud.debits === 'number' ? ud.debits : 0) - Math.min(signed, 0)),
        available: balAfter,
      }, { merge: true });
    }
    return {
      transactionType: typeof row.type === 'string' ? row.type : 'transaction',
      amount: signed,
      propertyId: typeof row.propertyId === 'string' ? row.propertyId : null,
      propertyName: typeof row.propertyName === 'string' ? row.propertyName : null,
    };
  });
}

/** The schedule a cancellation or transfer names, checked against the customer it claims. */
async function loadChangedSchedule(db: FirebaseFirestore.Firestore, input: ScheduleChangeData) {
  if (typeof input.scheduleId !== 'string' || !SCHEDULE_ID.test(input.scheduleId)) throw new ApprovalValidationError('Invalid schedule.');
  const snap = await db.doc(`paymentSchedules/${input.scheduleId}`).get();
  if (!snap.exists) throw new ApprovalValidationError('That payment schedule no longer exists.');
  const schedule = snap.data()!;
  if (schedule.customerId !== input.customerId || schedule.propertyId !== input.propertyId) {
    throw new ApprovalValidationError('That payment schedule belongs to another customer or property.');
  }
  const txSnap = await db.collection('transactions').where('customerId', '==', input.customerId).get();
  // Every row of the house the customer still holds: payments, reservation, refunds, adjustments.
  const houseTx = txSnap.docs.filter((d) => d.data().propertyId === input.propertyId && !d.data().releasedAt);
  return { snap, schedule, houseTx };
}

/**
 * Unlink a house for non-payment (team QA 2026-10-26, Bench: cancel, keep history). The schedule
 * moves to `cancelledSchedules/` (same id) so no reader of `paymentSchedules` sees a dead one, and
 * the customer's rows for the house stay in the ledger stamped `releasedAt`: still history, no
 * longer a hold (`isHoldingTransaction`). Balances are untouched; the money was really paid.
 */
async function execScheduleCancellation(db: FirebaseFirestore.Firestore, input: ScheduleChangeData, actorUid: string, actorName: string): Promise<string> {
  const { snap, schedule, houseTx } = await loadChangedSchedule(db, input);
  const batch = db.batch();
  batch.set(db.doc(`cancelledSchedules/${snap.id}`), {
    ...schedule,
    cancelledAt: FieldValue.serverTimestamp(),
    cancelledBy: actorUid,
    cancelledByName: actorName,
    cancellationReason: clampNoticeText(input.reason?.trim() || 'Non-payment'),
  });
  batch.delete(snap.ref);
  houseTx.forEach((d) => batch.update(d.ref, { releasedAt: FieldValue.serverTimestamp(), releasedScheduleId: snap.id }));
  await batch.commit();
  return snap.id;
}

/**
 * Move a house to another customer with its schedule and its rows (team QA 2026-10-26, Bench: move
 * everything). Both customers' aggregates move by exactly the moved rows, in one transaction, the
 * same arithmetic `execFinancialTransaction` used to add them.
 */
async function execPropertyTransfer(db: FirebaseFirestore.Firestore, input: ScheduleChangeData, actorUid: string, actorName: string): Promise<string> {
  const toId = input.toCustomerId;
  if (typeof toId !== 'string' || !SCHEDULE_ID.test(toId)) throw new ApprovalValidationError('Choose the customer to transfer to.');
  if (toId === input.customerId) throw new ApprovalValidationError('Choose a different customer.');
  const { snap, houseTx } = await loadChangedSchedule(db, input);

  let avail = 0, reserved = 0, credit = 0, debit = 0;
  for (const d of houseTx) {
    const amt = Number(d.data().amount ?? 0);
    if (d.data().type === 'reservation') reserved += amt; else avail += amt;
    if (amt > 0) credit += amt; else debit += amt;
  }
  const fromUserRef = db.doc(`users/${input.customerId}`);
  const toUserRef = db.doc(`users/${toId}`);
  const fromBalRef = db.doc(`accountBalances/${input.customerId}`);
  const toBalRef = db.doc(`accountBalances/${toId}`);
  const num = (v: unknown) => (typeof v === 'number' ? v : 0);

  await db.runTransaction(async (tx) => {
    const [fromUser, toUser, fromBal, toBal] = await Promise.all([tx.get(fromUserRef), tx.get(toUserRef), tx.get(fromBalRef), tx.get(toBalRef)]);
    const to = toUser.data();
    if (!toUser.exists || to?.role !== 'client') throw new ApprovalValidationError('A property can only be transferred to a customer.');
    if (to?.archived === true) throw new ApprovalValidationError('That customer account is archived.');
    const toName = String(to?.name ?? input.toCustomerName ?? '');
    const toEmail = String(to?.email ?? input.toCustomerEmail ?? '');

    const move = (user: FirebaseFirestore.DocumentSnapshot, bal: FirebaseFirestore.DocumentSnapshot, sign: 1 | -1) => {
      const u = user.data() ?? {};
      const b = bal.exists ? bal.data()! : {};
      const balAfter = roundCurrency((typeof b.availableBalance === 'number' ? b.availableBalance : num(u.available)) + sign * avail);
      return {
        bal: { availableBalance: balAfter, reservedAmount: roundCurrency(num(b.reservedAmount) + sign * reserved), totalPaid: roundCurrency(Math.max(0, num(b.totalPaid) + sign * avail)), lastUpdated: FieldValue.serverTimestamp() },
        user: { available: balAfter, credits: roundCurrency(num(u.credits) + sign * credit), debits: roundCurrency(num(u.debits) + sign * debit) },
      };
    };
    const from = move(fromUser, fromBal, -1);
    const into = move(toUser, toBal, 1);
    const transferredFrom = { customerId: input.customerId, customerName: input.customerName ?? '', at: new Date().toISOString(), by: actorUid, byName: actorName };
    tx.update(snap.ref, { customerId: toId, customerName: toName, customerEmail: toEmail, transferredFrom, updatedAt: FieldValue.serverTimestamp() });
    houseTx.forEach((d) => tx.update(d.ref, { customerId: toId, customerName: toName, customerEmail: toEmail, transferredFromCustomerId: input.customerId }));
    tx.set(fromBalRef, { customerId: input.customerId, ...from.bal }, { merge: true });
    tx.set(fromUserRef, from.user, { merge: true });
    tx.set(toBalRef, { customerId: toId, ...into.bal }, { merge: true });
    tx.set(toUserRef, into.user, { merge: true });
  });
  return snap.id;
}

/**
 * Credits the customer's payments to their schedule's periods and writes what is still due onto
 * `accountBalances` (B97). The server half of `syncCustomerPaymentSchedule` in `financial.ts`: every
 * financial write goes through this route, so without it nothing in production ever reconciled.
 */
async function syncScheduleDues(db: FirebaseFirestore.Firestore, customerId: string, propertyId?: string | null, clearWhenNone = false) {
  const schedSnap = await db.collection('paymentSchedules').where('customerId', '==', customerId).get();
  if (schedSnap.empty) {
    // After an unlink or a transfer away, the dues of the schedule that left must not linger.
    if (clearWhenNone) await db.doc(`accountBalances/${customerId}`).set({ customerId, totalDue: 0, monthlyDue: 0, nextPaymentDate: null, paymentScheduleId: null, lastUpdated: FieldValue.serverTimestamp() }, { merge: true });
    return;
  }
  const millis = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : 0);
  const target =
    (propertyId ? schedSnap.docs.find((d) => d.data().propertyId === propertyId) : undefined) ??
    [...schedSnap.docs].sort((l, r) => millis(r.data().updatedAt ?? r.data().createdAt) - millis(l.data().updatedAt ?? l.data().createdAt))[0]!;
  const sched = target.data();

  const txSnap = await db.collection('transactions').where('customerId', '==', customerId).get();
  const amountAlreadyPaid = roundCurrency(Math.max(0, txSnap.docs
    .filter((d) => d.data().status === 'completed' && d.data().propertyId === sched.propertyId && !d.data().releasedAt)
    .reduce((s, d) => s + Number(d.data().amount ?? 0), 0)));
  const reconciliation = applyPaidAmountToSchedule(
    Array.isArray(sched.payments) ? sched.payments : [],
    paidTowardPeriods(amountAlreadyPaid, { totalPrice: Number(sched.totalPrice ?? 0), originalPropertyPrice: sched.originalPropertyPrice }),
  );

  await target.ref.update({ payments: reconciliation.payments, amountAlreadyPaid, updatedAt: FieldValue.serverTimestamp() });
  await db.doc(`accountBalances/${customerId}`).set({
    customerId,
    totalDue: reconciliation.totalDue,
    monthlyDue: reconciliation.monthlyDue,
    nextPaymentDate: reconciliation.nextPaymentDate,
    paymentScheduleId: target.id,
    lastUpdated: FieldValue.serverTimestamp(),
  }, { merge: true });
}

type UnitStatus = 'Available' | 'Reserved' | 'Sold';

/**
 * What a record does to the unit's status (team QA 2026-10-26, Gacis): a transaction that holds the
 * house (a reservation or a payment, `HOLDING_TRANSACTION_TYPES`) makes an Available house Reserved,
 * so its status agrees with one buyer per house; a payment schedule makes it Sold, from Available or Reserved; an unlink
 * for non-payment makes a Reserved or Sold house Available again. Every other move is left alone, so
 * a staff-set state is never overwritten by the wrong record. The parcel follows the house.
 */
const UNIT_STATUS_MOVES: Record<'reservation' | 'schedule' | 'unlink' | 'stillReserved', { to: UnitStatus; from: UnitStatus[] }> = {
  reservation: { to: 'Reserved', from: ['Available'] },
  schedule: { to: 'Sold', from: ['Available', 'Reserved'] },
  unlink: { to: 'Available', from: ['Reserved', 'Sold'] },
  // Still held by a reservation or payment only.
  stillReserved: { to: 'Reserved', from: ['Available', 'Sold'] },
};

/** Never fails the approval: the money is already written. */
async function moveUnitStatusBestEffort(db: FirebaseFirestore.Firestore, propertyId: unknown, move: keyof typeof UNIT_STATUS_MOVES) {
  const { to, from } = UNIT_STATUS_MOVES[move];
  try {
    if (typeof propertyId !== 'string' || !propertyId) return;
    const propRef = db.doc(`properties/${propertyId}`);
    const prop = await propRef.get();
    if (!prop.exists || !from.includes(prop.data()?.status)) return;
    await propRef.update({ status: to, updatedAt: FieldValue.serverTimestamp() });
    const lotId = prop.data()?.lotId;
    if (typeof lotId !== 'string' || !lotId) return;
    const lotRef = db.doc(`lots/${lotId}`);
    const lotFrom = from.map((s) => s.toLowerCase());
    if (lotFrom.includes((await lotRef.get()).data()?.status)) {
      await lotRef.update({ status: to.toLowerCase(), updatedAt: FieldValue.serverTimestamp() });
    }
  } catch (statusError) {
    console.warn(`[approve-pending] Failed to mark the property ${to} after approval:`, statusError);
  }
}

/**
 * After a hold is released (unlink, cancel reservation, void), the house's status follows whoever
 * still holds it: a schedule -> Sold, a reservation or payment -> Reserved, nobody -> Available.
 * Before this each path had its own check, and unlink had none, so a held house could show Available.
 */
async function settleUnitStatusBestEffort(db: FirebaseFirestore.Firestore, propertyId: unknown) {
  if (typeof propertyId !== 'string' || !propertyId) return;
  try {
    const holder = await otherHolderOf(db, propertyId, '');
    await moveUnitStatusBestEffort(db, propertyId, !holder ? 'unlink' : holder.via === 'schedule' ? 'schedule' : 'stillReserved');
  } catch (settleError) {
    console.warn('[approve-pending] Failed to settle the property status after a release:', settleError);
  }
}

/** Never fails the approval: the ledger row or schedule is already written. */
async function syncScheduleDuesBestEffort(db: FirebaseFirestore.Firestore, data: Record<string, unknown>, clearWhenNone = false) {
  try {
    await syncScheduleDues(db, String(data.customerId), typeof data.propertyId === 'string' ? data.propertyId : null, clearWhenNone);
  } catch (syncError) {
    console.warn('[approve-pending] Failed to sync the schedule dues after approval:', syncError);
  }
}

/**
 * Once anyone decides a request, the "... Pending Approval" notices in the reviewers' bells are
 * done. Left there unread they read as payments still waiting while the Approvals page says none
 * (QA 2026-10-13). Best-effort: a failure here must never fail the decision itself.
 */
async function clearPendingNotices(db: FirebaseFirestore.Firestore, pendingId: string) {
  try {
    const snap = await db.collection('notifications').where('relatedId', '==', pendingId).get();
    const stale = snap.docs.filter((d) => /Pending Approval$/.test(String(d.data().title ?? '')));
    if (stale.length === 0) return;
    const batch = db.batch();
    stale.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    console.warn('[approve-pending] Could not clear the pending-approval notices:', err);
  }
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    const idToken = authHeader?.replace('Bearer ', '');
    if (!idToken) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const app = getAdminApp();
    let approverUid: string;
    let approverRole: string;
    let approverName: string;
    try {
      const decoded = await getAuth(app).verifyIdToken(idToken);
      // Staff 2FA: inert until the account's token carries `sf_required` (see staffSecondFactor.ts).
      if (!secondFactorSatisfied(decoded)) {
        return NextResponse.json({ error: 'Second factor required' }, { status: 403 });
      }
      approverUid = decoded.uid;
      const db = getFirestore(app);
      const userSnap = await db.doc(`users/${approverUid}`).get();
      approverRole = userSnap.exists ? String(userSnap.data()!.role ?? '') : '';
      approverName = userSnap.exists ? String(userSnap.data()!.name ?? '') : '';
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only staff can ever reach a request; which one each may decide is checked below.
    if (approverRole !== 'owner' && approverRole !== 'accountant') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = (await req.json()) as { pendingId: string; action: 'approve' | 'reject'; rejectionReason?: string };
    if (!body.pendingId || (body.action !== 'approve' && body.action !== 'reject')) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    const db = getFirestore(app);
    const pendingRef = db.doc(`pendingApprovals/${body.pendingId}`);
    const pendingSnap = await pendingRef.get();
    if (!pendingSnap.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const pending = pendingSnap.data()!;

    // No staff activity waits for the Owner (Bench, 2026-10-21): the accountant's save carries out
    // its own record at once; the Owner decides only an older staff account request
    // (src/lib/approvalScope.ts). Nobody else, the Director included, decides anything here.
    if (!canDecidePendingApproval({ uid: approverUid, role: approverRole }, { type: pending.type, submittedBy: pending.submittedBy }, body.action)) {
      return NextResponse.json({ error: 'You cannot act on this request' }, { status: 403 });
    }
    const selfRecorded = pending.submittedBy === approverUid;

    // Atomically claim the pending doc so two near-simultaneous approve/reject
    // calls for the same pendingId can't both pass the status check and both execute
    // (e.g. double-crediting a financial transaction).
    const claimed = await db.runTransaction(async (tx) => {
      const snap = await tx.get(pendingRef);
      if (!snap.exists) return false;
      const snapData = snap.data()!;
      if (snapData.status !== 'pending' || snapData.processing === true) return false;
      tx.update(pendingRef, { processing: true });
      return true;
    });
    if (!claimed) return NextResponse.json({ error: 'Already reviewed' }, { status: 409 });

    const now = new Date().toISOString();

    try {
      if (body.action === 'reject') {
        await clearPendingNotices(db, body.pendingId);
        await pendingRef.update({ status: 'rejected', processing: false, reviewedBy: approverUid, reviewedByName: approverName, reviewedAt: now, rejectionReason: body.rejectionReason ?? '' });
        // Notify submitter. QA #14: the message names the item (from the claimed pending doc, never
        // the request body) and relatedId points at it, so two decisions never read identically.
        await db.collection('notifications').add({ uid: pending.submittedBy, type: 'system', title: 'Request Rejected', message: buildPendingDecisionMessage(pending.type, pending.data, 'rejected', approverName, body.rejectionReason), relatedId: body.pendingId, read: false, createdAt: FieldValue.serverTimestamp() });
        return NextResponse.json({ ok: true });
      }

      // Execute the action
      const data = pending.data as Record<string, unknown>;
      let resultId: string | null = null;
      // Set only by the staff_account branch; see StaffCredentials in src/lib/staffAccounts.ts.
      let staffCredentials: StaffCredentials | null = null;
      // Set only by the staff_account branch: how the new work address's forwarding ended up.
      let mailForward: MailForwardState | null = null;
      let credentialsMail: CredentialsMail | null = null;

      if (pending.type === 'financial_transaction') {
        resultId = await execFinancialTransaction(db, data as unknown as CreateFinancialTransactionInput, approverUid, approverName);
        await syncScheduleDuesBestEffort(db, data);
        if (HOLDING_TRANSACTION_TYPES.includes(String(data.type))) await moveUnitStatusBestEffort(db, data.propertyId, 'reservation');
      } else if (pending.type === 'payment_schedule') {
        resultId = await execPaymentSchedule(db, data as unknown as CreatePaymentScheduleInput);
        await syncScheduleDuesBestEffort(db, data);
        await moveUnitStatusBestEffort(db, data.propertyId, 'schedule');
        const sourceQuotationId = typeof data.sourceQuotationId === 'string' ? data.sourceQuotationId : null;
        if (sourceQuotationId) {
          try {
            await db.doc(`quotations/${sourceQuotationId}`).update({ convertedToScheduleId: resultId });
          } catch (linkError) {
            console.warn('[approve-pending] Failed to link converted schedule back to source quotation:', linkError);
          }
        }
      } else if (pending.type === 'schedule_cancellation') {
        const change = data as unknown as ScheduleChangeData;
        resultId = await execScheduleCancellation(db, change, approverUid, approverName);
        await syncScheduleDuesBestEffort(db, data, true);
        await settleUnitStatusBestEffort(db, change.propertyId);
      } else if (pending.type === 'reservation_cancellation') {
        const change = data as unknown as ReservationCancellationData;
        resultId = await execReservationCancellation(db, change, approverUid, approverName);
        await settleUnitStatusBestEffort(db, change.propertyId);
      } else if (pending.type === 'transaction_void') {
        const change = data as unknown as TransactionVoidData;
        // The ledger row is the truth: its type, amount and house replace what the record claimed, for
        // the status move, the notices and the activity record alike (`data` is `pending.data`).
        Object.assign(data, await execTransactionVoid(db, change, approverUid, approverName));
        resultId = change.transactionId;
        await pendingRef.update({ data });
        await syncScheduleDuesBestEffort(db, data);
        await settleUnitStatusBestEffort(db, change.propertyId);
      } else if (pending.type === 'property_transfer') {
        const change = data as unknown as ScheduleChangeData;
        resultId = await execPropertyTransfer(db, change, approverUid, approverName);
        await syncScheduleDuesBestEffort(db, data, true);
        await syncScheduleDuesBestEffort(db, { customerId: change.toCustomerId, propertyId: change.propertyId });
      } else if (pending.type === 'property_listing') {
        const prop = data as unknown as PropertyListingData;
        const areaProblem = lotListingProblem(prop);
        if (areaProblem) throw new ApprovalValidationError(areaProblem);
        if (prop.lotId && (typeof prop.lotId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(prop.lotId))) throw new ApprovalValidationError('Invalid lot id.');
        if (isLotOnly(prop.type)) {
          const lot = prop.lotId ? await db.doc(`lots/${prop.lotId}`).get() : null;
          const rate = lot?.data()?.pricePerSqm;
          prop.priceBasis = typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? 'parcel-rate' : 'lot-area-estimate';
          prop.price = lotTotalPrice({ areaSqm: prop.lotArea!, pricePerSqm: typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null })!;
          if (!Number.isFinite(prop.price)) throw new ApprovalValidationError('Invalid lot price.');
        }
        if (typeof prop.propertyId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(prop.propertyId)) {
          throw new ApprovalValidationError('Invalid property id.');
        }
        const propRef = db.doc(`properties/${prop.propertyId}`);
        // A NEW listing only: `set` would otherwise replace an existing property whole.
        if ((await propRef.get()).exists) throw new ApprovalValidationError('That property already exists.');
        await propRef.set({ ...prop, createdAt: now, updatedAt: now });
        resultId = prop.propertyId;

        // Link the parcel back to the design now that the property actually exists. This is the
        // ONLY place `lots/{id}.propertyId` is ever written: the field has existed in the Lot type
        // on both platforms since the lot map shipped and nothing had ever set it.
        //
        // **Here rather than at submit, deliberately.** A property listing is an SOD item -- the
        // `properties/` doc does not exist until this moment -- so claiming the parcel any earlier
        // would point it at a property that a rejection might delete from existence, leaving a lot
        // permanently reserved by nothing.
        //
        // Best-effort, in its own try/catch, for the same reason the response-history writes are:
        // the property was created successfully and a failed back-link must not turn an approval
        // the approver already saw succeed into a reported failure. Same shape as the quotation
        // back-link a few lines above.
        if (prop.lotId) {
          try {
            const lotRef = db.doc(`lots/${prop.lotId}`);
            const lot = await lotRef.get();
            // Never take a parcel already linked to another design.
            if (lot.exists && lot.data()?.propertyId) throw new Error('lot already linked to another property');
            await lotRef.update({
              propertyId: prop.propertyId,
              updatedAt: now,
            });
          } catch (linkError) {
            console.warn(
              '[approve-pending] Failed to link approved property back to its lot:',
              linkError
            );
          }
        }
      } else if (pending.type === 'staff_account') {
        const staff = data as unknown as StaffAccountData;
        const ALLOWED_STAFF_ROLES = ['broker', 'accountant', 'marketing'] as const;
        if (!ALLOWED_STAFF_ROLES.includes(staff.role as (typeof ALLOWED_STAFF_ROLES)[number])) {
          throw new ApprovalValidationError('Invalid staff role');
        }
        const checked = validateStaffAccountInput(staff, staff.role as (typeof ALLOWED_STAFF_ROLES)[number]);
        if (!checked.ok) throw new ApprovalValidationError(checked.error);
        // Shared with the Owner's New Director form (src/lib/staffAccountServer.ts): a generated
        // temporary password, forwarding, the email to the personal inbox, and the must-change flag.
        const created = await createStaffAccount(app, db, checked.input, now, 'approve-pending');
        staffCredentials = created.staffCredentials;
        mailForward = created.mailForward;
        credentialsMail = created.credentialsMail;
        resultId = created.uid;
      }

      await clearPendingNotices(db, body.pendingId);
      await pendingRef.update({ status: 'approved', processing: false, reviewedBy: approverUid, reviewedByName: approverName, reviewedAt: now });
      // Notify submitter -- naming the item and pointing at it (QA #14), as the rejection does. Not
      // when the submitter carried out its own record: telling the accountant "your request was
      // approved by you" is noise.
      if (!selfRecorded) await db.collection('notifications').add({ uid: pending.submittedBy, type: 'system', title: 'Request Approved', message: buildPendingDecisionMessage(pending.type, pending.data, 'approved', approverName), relatedId: body.pendingId, read: false, createdAt: FieldValue.serverTimestamp() });
      // Tell the customer too (QA 2026-10-20): their balance changed and nothing said so. Written on
      // the Admin SDK like the notice above, so it also needs its own push. Best-effort: the approval
      // has already been executed and must not be reported as failed over a notice.
      const customerId = typeof data.customerId === 'string' ? data.customerId : null;
      const customerNotice = customerId ? buildCustomerApprovalNotice(pending.type, pending.data) : null;
      if (customerId && customerNotice) {
        try {
          // A permanently deleted customer (unlinking their leftover schedule) has nobody to read it.
          if ((await db.doc(`users/${customerId}`).get()).exists) {
            await db.collection('notifications').add({ uid: customerId, type: 'financial', ...customerNotice, relatedId: resultId ?? body.pendingId, read: false, createdAt: FieldValue.serverTimestamp() });
            await pushToUids(app, [customerId], { type: 'financial', ...customerNotice });
            await emailCustomerNotice(db, customerId, customerNotice);
          }
        } catch (noticeError) {
          console.error('[approve-pending] customer notice failed', noticeError);
        }
      }
      const toCustomerId = pending.type === 'property_transfer' && typeof data.toCustomerId === 'string' ? data.toCustomerId : null;
      if (toCustomerId) {
        const recipientNotice = buildTransferRecipientNotice(pending.data);
        try {
          await db.collection('notifications').add({ uid: toCustomerId, type: 'financial', ...recipientNotice, relatedId: resultId ?? body.pendingId, read: false, createdAt: FieldValue.serverTimestamp() });
          await pushToUids(app, [toCustomerId], { type: 'financial', ...recipientNotice });
          await emailCustomerNotice(db, toCustomerId, recipientNotice);
        } catch (noticeError) {
          console.error('[approve-pending] transfer recipient notice failed', noticeError);
        }
      }
      // The Owner and Director (and, for a listing, broker and marketing) hear of an accountant's own record.
      const activityNotice = selfRecorded ? buildActivityNotice(pending.type, pending.data, approverName) : null;
      if (activityNotice) {
        const { roles, ...notice } = activityNotice;
        await notifyRolesServer(app, db, roles, { type: 'system', ...notice, relatedId: body.pendingId }, 'approve-pending');
      }

      return NextResponse.json({ ok: true, resultId, ...(staffCredentials ? { staffCredentials } : {}), ...(mailForward ? { mailForward } : {}), ...(credentialsMail ? { credentialsMail } : {}) });
    } catch (err) {
      // Release the claim so a fixed retry (or a legitimate re-attempt) isn't
      // permanently locked out by the still-pending status + processing flag.
      await pendingRef.update({ processing: false }).catch(() => {});
      if (err instanceof ApprovalValidationError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }
  } catch (err) {
    console.error('[approve-pending]', err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
