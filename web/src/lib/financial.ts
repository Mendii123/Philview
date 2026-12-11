import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebaseClient";
import {
  buildDefaultBalance,
  mapAccountBalanceDoc,
  type AccountBalanceRecord,
  type LegacyFinancialTransaction,
} from "./accountBalanceShape";
import { applyPaidAmountToSchedule, paidTowardPeriods } from "./scheduleReconciliation";
import { heldPropertyIds } from "./listingAccess";

// The accountBalances shape and its mappers live in ./accountBalanceShape (pure) so Philip's server-side
// facts read a balance through the same mapper the Balance page uses. Re-exported so no import changes.
export { mapAccountBalanceDoc } from "./accountBalanceShape";
export type { AccountBalanceRecord, LegacyFinancialTransaction } from "./accountBalanceShape";

export type FinancialTransactionType = "payment" | "reservation" | "refund" | "adjustment";
export type FinancialPaymentMethod = "cash" | "bank-transfer" | "check" | "online" | "not-specified";
// "voided": team QA batch 6 (QF-11), set only by /api/approve-pending's transaction_void.
export type FinancialTransactionStatus = "completed" | "cancelled" | "voided";

export type FinancialTransactionRecord = {
  id: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  propertyId?: string;
  propertyName?: string;
  type: FinancialTransactionType;
  amount: number;
  description: string;
  paymentMethod?: FinancialPaymentMethod;
  referenceNumber?: string;
  status: FinancialTransactionStatus;
  createdAt?: Date;
  processedAt?: Date;
  processedBy?: string;
  processedByName?: string;
  balanceBefore: number;
  balanceAfter: number;
  recordedDate: string;
  /** Set when the house was unlinked for non-payment: kept as history, no longer a hold. */
  releasedAt?: Date;
  /** Why the row was voided (QF-11); set with status "voided". */
  voidReason?: string;
};

export type PaymentScheduleStatus = "pending" | "paid" | "overdue";

export type PaymentSchedulePaymentRecord = {
  periodNumber: number;
  dueDate: Date;
  principal: number;
  interest: number;
  totalPayment: number;
  remainingBalance: number;
  status: PaymentScheduleStatus;
  paidDate?: Date | null;
  paidAmount?: number;
};

export type PaymentScheduleRecord = {
  id: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  propertyId: string;
  propertyName?: string;
  propertyType: string;
  totalPrice: number;
  downPayment: number;
  downPaymentPercentage: number;
  loanAmount: number;
  interestRate: number;
  termMonths: number;
  monthlyAmortization: number;
  totalInterest: number;
  totalAmountPayable: number;
  startDate: Date;
  endDate: Date;
  payments: PaymentSchedulePaymentRecord[];
  amountAlreadyPaid?: number;
  originalPropertyPrice?: number;
  createdAt?: Date;
  updatedAt?: Date;
  createdBy?: string;
  createdByName?: string;
};

export type CreateFinancialTransactionInput = {
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  propertyId?: string;
  propertyName?: string;
  type: FinancialTransactionType;
  amount: number;
  description: string;
  paymentMethod?: FinancialPaymentMethod;
  referenceNumber?: string;
  recordedDate?: string;
  processedBy?: string;
  processedByName?: string;
};

export type CreatePaymentScheduleInput = {
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  propertyId: string;
  propertyName?: string;
  propertyType?: string;
  totalPrice: number;
  downPaymentPercentage: number;
  /** Team QA 2026-10-26: the down payment as entered; when set, the server derives the percentage. */
  downPaymentAmount?: number | null;
  interestRate: number;
  termMonths: number;
  startDate: string;
  createdBy?: string;
  createdByName?: string;
};

export type RecalculatePaymentScheduleInput = {
  scheduleId: string;
  interestRate?: number;
  termMonths?: number;
  startDate?: string;
};

const roundCurrency = (value: number) => Math.round(value * 100) / 100;

const coerceDate = (value: unknown): Date | undefined => {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  if (typeof value === "object") {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === "function") {
      return candidate.toDate();
    }
    if (typeof candidate.seconds === "number") {
      return new Date(candidate.seconds * 1000);
    }
  }
  return undefined;
};

const formatDateInput = (value: Date) => value.toISOString().split("T")[0];

const getSignedTransactionAmount = (type: FinancialTransactionType, rawAmount: number) => {
  const magnitude = Math.abs(rawAmount);
  if (type === "refund") return -magnitude;
  if (type === "adjustment") return rawAmount;
  return magnitude;
};

export const calculateMonthlyAmortization = (
  principal: number,
  annualInterestRate: number,
  termMonths: number
) => {
  if (principal <= 0) return 0;
  if (annualInterestRate === 0) {
    return principal / termMonths;
  }

  const monthlyRate = annualInterestRate / 12 / 100;
  const numerator = monthlyRate * Math.pow(1 + monthlyRate, termMonths);
  const denominator = Math.pow(1 + monthlyRate, termMonths) - 1;
  return principal * (numerator / denominator);
};

const generateSchedulePayments = (
  principal: number,
  annualInterestRate: number,
  termMonths: number,
  startDate: Date
) => {
  const monthlyPayment = roundCurrency(
    calculateMonthlyAmortization(principal, annualInterestRate, termMonths)
  );
  const monthlyRate = annualInterestRate / 12 / 100;
  const payments: PaymentSchedulePaymentRecord[] = [];
  let remainingBalance = principal;

  for (let index = 1; index <= termMonths; index += 1) {
    const interest = roundCurrency(remainingBalance * monthlyRate);
    let principalPayment = roundCurrency(monthlyPayment - interest);
    if (index === termMonths) {
      principalPayment = roundCurrency(remainingBalance);
    }
    remainingBalance = roundCurrency(Math.max(0, remainingBalance - principalPayment));
    const dueDate = new Date(startDate);
    dueDate.setMonth(dueDate.getMonth() + index);
    payments.push({
      periodNumber: index,
      dueDate,
      principal: principalPayment,
      interest,
      totalPayment: roundCurrency(principalPayment + interest),
      remainingBalance,
      status: "pending",
      paidAmount: 0,
      paidDate: null,
    });
  }

  return {
    payments,
    monthlyPayment,
    totalInterest: roundCurrency(payments.reduce((sum, payment) => sum + payment.interest, 0)),
    endDate: payments.length ? payments[payments.length - 1].dueDate : startDate,
  };
};

/**
 * What a payment schedule for this loan will total. NOT monthly x term: every period's interest is
 * rounded and the last period takes what is left, so the two differ by a centavo or more. A quotation
 * uses this so its estimate equals the schedule the customer gets when it is accepted.
 */
export const calculateAmortizationTotals = (
  principal: number,
  annualInterestRate: number,
  termMonths: number
) => {
  const { monthlyPayment, totalInterest } = generateSchedulePayments(
    principal,
    annualInterestRate,
    termMonths,
    new Date(0)
  );
  return { monthlyPayment, totalInterest, totalPayable: roundCurrency(principal + totalInterest) };
};

export const mapFinancialTransactionDoc = (
  snapshot: Pick<QueryDocumentSnapshot<DocumentData, DocumentData>, "id" | "data">
): FinancialTransactionRecord => {
  const data = snapshot.data({ serverTimestamps: 'estimate' });
  return {
    id: snapshot.id,
    customerId: String(data.customerId ?? ""),
    customerName: typeof data.customerName === "string" ? data.customerName : undefined,
    customerEmail: typeof data.customerEmail === "string" ? data.customerEmail : undefined,
    propertyId: typeof data.propertyId === "string" ? data.propertyId : undefined,
    propertyName: typeof data.propertyName === "string" ? data.propertyName : undefined,
    type: (data.type as FinancialTransactionType) ?? "payment",
    amount: Number(data.amount ?? 0),
    description: typeof data.description === "string" ? data.description : "",
    paymentMethod:
      typeof data.paymentMethod === "string" ? (data.paymentMethod as FinancialPaymentMethod) : undefined,
    referenceNumber: typeof data.referenceNumber === "string" ? data.referenceNumber : undefined,
    status: (data.status as FinancialTransactionStatus) ?? "completed",
    createdAt: coerceDate(data.createdAt),
    processedAt: coerceDate(data.processedAt),
    processedBy: typeof data.processedBy === "string" ? data.processedBy : undefined,
    processedByName: typeof data.processedByName === "string" ? data.processedByName : undefined,
    balanceBefore: Number(data.balanceBefore ?? 0),
    balanceAfter: Number(data.balanceAfter ?? 0),
    releasedAt: coerceDate(data.releasedAt),
    voidReason: typeof data.voidReason === "string" ? data.voidReason : undefined,
    recordedDate:
      typeof data.recordedDate === "string"
        ? data.recordedDate
        : formatDateInput(coerceDate(data.createdAt) ?? new Date()),
  };
};

export const mapPaymentScheduleDoc = (
  snapshot: Pick<QueryDocumentSnapshot<DocumentData, DocumentData>, "id" | "data">
): PaymentScheduleRecord => {
  const data = snapshot.data({ serverTimestamps: 'estimate' });
  const rawPayments = Array.isArray(data.payments) ? data.payments : [];
  return {
    id: snapshot.id,
    customerId: String(data.customerId ?? ""),
    customerName: typeof data.customerName === "string" ? data.customerName : undefined,
    customerEmail: typeof data.customerEmail === "string" ? data.customerEmail : undefined,
    propertyId: String(data.propertyId ?? ""),
    propertyName: typeof data.propertyName === "string" ? data.propertyName : undefined,
    propertyType: typeof data.propertyType === "string" ? data.propertyType : "Property",
    totalPrice: Number(data.totalPrice ?? 0),
    downPayment: Number(data.downPayment ?? 0),
    downPaymentPercentage: Number(data.downPaymentPercentage ?? 0),
    loanAmount: Number(data.loanAmount ?? 0),
    interestRate: Number(data.interestRate ?? 0),
    termMonths: Number(data.termMonths ?? 0),
    monthlyAmortization: Number(data.monthlyAmortization ?? 0),
    totalInterest: Number(data.totalInterest ?? 0),
    totalAmountPayable: Number(data.totalAmountPayable ?? 0),
    startDate: coerceDate(data.startDate) ?? new Date(),
    endDate: coerceDate(data.endDate) ?? new Date(),
    payments: rawPayments.map((payment, index) => ({
      periodNumber: Number(payment.periodNumber ?? index + 1),
      dueDate: coerceDate(payment.dueDate) ?? new Date(),
      principal: Number(payment.principal ?? 0),
      interest: Number(payment.interest ?? 0),
      totalPayment: Number(payment.totalPayment ?? 0),
      remainingBalance: Number(payment.remainingBalance ?? 0),
      status: (payment.status as PaymentScheduleStatus) ?? "pending",
      paidAmount: typeof payment.paidAmount === "number" ? payment.paidAmount : 0,
      paidDate: coerceDate(payment.paidDate) ?? null,
    })),
    amountAlreadyPaid: Number(data.amountAlreadyPaid ?? 0),
    originalPropertyPrice: Number(data.originalPropertyPrice ?? data.totalPrice ?? 0),
    createdAt: coerceDate(data.createdAt),
    updatedAt: coerceDate(data.updatedAt),
    createdBy: typeof data.createdBy === "string" ? data.createdBy : undefined,
    createdByName: typeof data.createdByName === "string" ? data.createdByName : undefined,
  };
};

/** Every customer's `accountBalances/{uid}` aggregate, live. Read is financial staff only (rules). */
export function subscribeToAccountBalances(
  onUpdate: (balances: AccountBalanceRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "accountBalances"),
    (snap) => onUpdate(snap.docs.map(mapAccountBalanceDoc)),
    (error) => onError?.(error)
  );
}

/** One-shot read of the houses a signed-in customer holds (one buyer per house, `listingAccess.ts`). */
export async function loadHeldPropertyIds(uid: string): Promise<Set<string>> {
  const [schedules, transactions] = await Promise.all([
    getDocs(query(collection(db, "paymentSchedules"), where("customerId", "==", uid))),
    getDocs(query(collection(db, "transactions"), where("customerId", "==", uid))),
  ]);
  return heldPropertyIds(
    schedules.docs.map((d) => d.data({ serverTimestamps: 'estimate' }) as { propertyId?: string }),
    transactions.docs.map((d) => d.data({ serverTimestamps: 'estimate' }) as { propertyId?: string; type?: string }),
  );
}

export const generateTransactionReferenceNumber = () => {
  const now = new Date();
  const datePart =
    now.getFullYear().toString() +
    String(now.getMonth() + 1).padStart(2, "0") +
    String(now.getDate()).padStart(2, "0");
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const randomBytes = crypto.getRandomValues(new Uint8Array(5));
  const suffix = Array.from(randomBytes).map((b) => chars[b % chars.length]).join("");
  return `TXN-${datePart}-${suffix}`;
};

export async function ensureAccountBalanceRecord(
  customerId: string,
  initial?: Partial<AccountBalanceRecord>
) {
  const balanceRef = doc(db, "accountBalances", customerId);
  const balanceSnapshot = await getDoc(balanceRef);
  if (balanceSnapshot.exists()) {
    return {
      ...buildDefaultBalance(customerId),
      ...(balanceSnapshot.data({ serverTimestamps: 'estimate' }) as Partial<AccountBalanceRecord>),
    } as AccountBalanceRecord;
  }

  const userSnapshot = await getDoc(doc(db, "users", customerId));
  const defaults = buildDefaultBalance(customerId, userSnapshot.exists() ? userSnapshot.data({ serverTimestamps: 'estimate' }) : undefined);
  const payload = {
    ...defaults,
    ...initial,
    customerId,
    lastUpdated: serverTimestamp(),
  };
  await setDoc(balanceRef, payload, { merge: true });
  return {
    ...defaults,
    ...initial,
    customerId,
    lastUpdated: new Date(),
  };
}

export async function createFinancialTransaction(input: CreateFinancialTransactionInput) {
  if (!input.customerId) throw new Error("Customer is required.");
  if (!input.description.trim()) throw new Error("Description is required.");
  if (!Number.isFinite(input.amount) || input.amount === 0) {
    throw new Error("Amount must be a non-zero number.");
  }

  const signedAmount = roundCurrency(getSignedTransactionAmount(input.type, input.amount));
  const transactionRef = doc(collection(db, "transactions"));
  const userRef = doc(db, "users", input.customerId);
  const balanceRef = doc(db, "accountBalances", input.customerId);
  const recordedDate = input.recordedDate?.trim() || formatDateInput(new Date());

  await runTransaction(db, async (transaction) => {
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists()) {
      throw new Error("Customer record not found.");
    }

    const balanceSnapshot = await transaction.get(balanceRef);
    const userData = userSnapshot.data({ serverTimestamps: 'estimate' }) as Partial<DocumentData>;
    const currentBalance = balanceSnapshot.exists()
      ? ({
          ...buildDefaultBalance(input.customerId, userData),
          ...(balanceSnapshot.data({ serverTimestamps: 'estimate' }) as Partial<AccountBalanceRecord>),
        } as AccountBalanceRecord)
      : buildDefaultBalance(input.customerId, userData);

    const legacyTransactions = Array.isArray(userData.transactions)
      ? (userData.transactions as LegacyFinancialTransaction[])
      : [];
    const currentCredits =
      typeof userData.credits === "number"
        ? userData.credits
        : legacyTransactions.filter((item) => item.amount > 0).reduce((sum, item) => sum + item.amount, 0);
    const currentDebits =
      typeof userData.debits === "number"
        ? userData.debits
        : legacyTransactions.filter((item) => item.amount < 0).reduce((sum, item) => sum + item.amount, 0);
    const isReservation = input.type === "reservation";
    const availableDelta = isReservation ? 0 : signedAmount;
    const balanceBefore = roundCurrency(currentBalance.availableBalance);
    const balanceAfter = roundCurrency(balanceBefore + availableDelta);
    const creditsAfter = roundCurrency(currentCredits + Math.max(signedAmount, 0));
    const debitsAfter = roundCurrency(currentDebits + Math.min(signedAmount, 0));
    const totalPaidAfter = roundCurrency(
      Math.max(0, (typeof currentBalance.totalPaid === "number" ? currentBalance.totalPaid : currentCredits + currentDebits) + availableDelta)
    );
    const reservedBefore =
      typeof currentBalance.reservedAmount === "number" ? currentBalance.reservedAmount : 0;
    const reservedAfter = roundCurrency(reservedBefore + (isReservation ? signedAmount : 0));

    transaction.set(transactionRef, {
      customerId: input.customerId,
      customerName: input.customerName ?? userData.name ?? "",
      customerEmail: input.customerEmail ?? userData.email ?? "",
      propertyId: input.propertyId ?? null,
      propertyName: input.propertyName ?? null,
      type: input.type,
      amount: signedAmount,
      description: input.description.trim(),
      paymentMethod: input.paymentMethod ?? "not-specified",
      referenceNumber: input.referenceNumber ?? null,
      status: "completed",
      recordedDate,
      createdAt: serverTimestamp(),
      processedAt: serverTimestamp(),
      processedBy: input.processedBy ?? null,
      processedByName: input.processedByName ?? null,
      balanceBefore,
      balanceAfter,
    });

    transaction.set(
      balanceRef,
      {
        customerId: input.customerId,
        availableBalance: balanceAfter,
        reservedAmount: reservedAfter,
        totalPaid: totalPaidAfter,
        totalDue: typeof currentBalance.totalDue === "number" ? currentBalance.totalDue : 0,
        monthlyDue: typeof currentBalance.monthlyDue === "number" ? currentBalance.monthlyDue : 0,
        nextPaymentDate: currentBalance.nextPaymentDate ?? null,
        paymentScheduleId: currentBalance.paymentScheduleId ?? null,
        lastUpdated: serverTimestamp(),
      },
      { merge: true }
    );

    transaction.set(
      userRef,
      {
        credits: creditsAfter,
        debits: debitsAfter,
        available: balanceAfter,
      },
      { merge: true }
    );
  });

  try {
    await syncCustomerPaymentSchedule(input.customerId, input.propertyId);
  } catch (syncError) {
    // Transaction committed; schedule will re-sync on next operation for this customer.
    console.warn("[financial] syncCustomerPaymentSchedule failed after transaction commit:", syncError);
  }
  return transactionRef.id;
}

export async function createPaymentSchedule(input: CreatePaymentScheduleInput) {
  if (!input.customerId) throw new Error("Customer is required.");
  if (!input.propertyId) throw new Error("Property is required.");
  if (!Number.isFinite(input.totalPrice) || input.totalPrice <= 0) {
    throw new Error("Total price must be a positive number.");
  }

  const startDate = new Date(input.startDate);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error("Start date is invalid.");
  }

  const downPaymentPercentage = Number(input.downPaymentPercentage);
  const interestRate = Number(input.interestRate);
  const termMonths = Number(input.termMonths);
  if (!Number.isFinite(downPaymentPercentage) || downPaymentPercentage < 0 || downPaymentPercentage > 100) {
    throw new Error("Down payment percentage must be between 0 and 100.");
  }
  if (!Number.isFinite(interestRate) || interestRate < 0) {
    throw new Error("Interest rate must be zero or higher.");
  }
  if (!Number.isFinite(termMonths) || termMonths <= 0) {
    throw new Error("Term must be greater than zero.");
  }

  const transactionSnapshot = await getDocs(
    query(collection(db, "transactions"), where("customerId", "==", input.customerId))
  );
  const amountAlreadyPaid = roundCurrency(
    transactionSnapshot.docs
      .map(mapFinancialTransactionDoc)
      .filter(
        (transaction) =>
          transaction.status === "completed" &&
          transaction.propertyId === input.propertyId
      )
      .reduce((sum, transaction) => sum + transaction.amount, 0)
  );
  const remainingPrice = roundCurrency(Math.max(0, input.totalPrice - amountAlreadyPaid));
  if (remainingPrice <= 0) {
    throw new Error("This customer has already fully paid the selected property.");
  }

  const downPayment = roundCurrency(remainingPrice * (downPaymentPercentage / 100));
  const loanAmount = roundCurrency(remainingPrice - downPayment);
  const schedule = generateSchedulePayments(loanAmount, interestRate, termMonths, startDate);
  const scheduleRef = doc(collection(db, "paymentSchedules"));

  await setDoc(scheduleRef, {
    customerId: input.customerId,
    customerName: input.customerName ?? "",
    customerEmail: input.customerEmail ?? "",
    propertyId: input.propertyId,
    propertyName: input.propertyName ?? "",
    propertyType: input.propertyType ?? "Property",
    totalPrice: remainingPrice,
    downPayment,
    downPaymentPercentage,
    loanAmount,
    interestRate,
    termMonths,
    monthlyAmortization: schedule.monthlyPayment,
    totalInterest: schedule.totalInterest,
    totalAmountPayable: roundCurrency(loanAmount + schedule.totalInterest),
    startDate,
    endDate: schedule.endDate,
    payments: schedule.payments,
    amountAlreadyPaid,
    originalPropertyPrice: roundCurrency(input.totalPrice),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: input.createdBy ?? null,
    createdByName: input.createdByName ?? null,
  });

  try {
    await syncCustomerPaymentSchedule(input.customerId, input.propertyId);
  } catch (syncError) {
    console.warn("[financial] syncCustomerPaymentSchedule failed after schedule creation:", syncError);
  }
  return scheduleRef.id;
}

export async function recalculatePaymentScheduleRecord(input: RecalculatePaymentScheduleInput) {
  const scheduleRef = doc(db, "paymentSchedules", input.scheduleId);
  const scheduleSnapshot = await getDoc(scheduleRef);
  if (!scheduleSnapshot.exists()) {
    throw new Error("Payment schedule not found.");
  }

  const schedule = mapPaymentScheduleDoc(
    scheduleSnapshot as QueryDocumentSnapshot<DocumentData, DocumentData>
  );
  const startDate =
    input.startDate && input.startDate.trim()
      ? new Date(input.startDate)
      : schedule.startDate;
  if (Number.isNaN(startDate.getTime())) {
    throw new Error("Start date is invalid.");
  }

  const interestRate =
    typeof input.interestRate === "number" && Number.isFinite(input.interestRate)
      ? input.interestRate
      : schedule.interestRate;
  const termMonths =
    typeof input.termMonths === "number" && Number.isFinite(input.termMonths)
      ? input.termMonths
      : schedule.termMonths;

  // `totalPrice` is already the original price minus what was paid before the schedule existed.
  // Later payments are credited to the periods by the sync below, so netting `amountAlreadyPaid`
  // (which that sync keeps current) off the price here would count them twice.
  const basePrice = roundCurrency(Math.max(0, schedule.totalPrice));
  const downPayment = roundCurrency(basePrice * (schedule.downPaymentPercentage / 100));
  const loanAmount = roundCurrency(basePrice - downPayment);
  const recalculated = generateSchedulePayments(loanAmount, interestRate, termMonths, startDate);

  await updateDoc(scheduleRef, {
    totalPrice: basePrice,
    downPayment,
    loanAmount,
    interestRate,
    termMonths,
    monthlyAmortization: recalculated.monthlyPayment,
    totalInterest: recalculated.totalInterest,
    totalAmountPayable: roundCurrency(loanAmount + recalculated.totalInterest),
    startDate,
    endDate: recalculated.endDate,
    payments: recalculated.payments,
    updatedAt: serverTimestamp(),
  });

  try {
    await syncCustomerPaymentSchedule(schedule.customerId, schedule.propertyId);
  } catch (syncError) {
    console.warn("[financial] syncCustomerPaymentSchedule failed after recalculation:", syncError);
  }
}

export async function syncCustomerPaymentSchedule(customerId: string, propertyId?: string) {
  const scheduleSnapshot = await getDocs(
    query(collection(db, "paymentSchedules"), where("customerId", "==", customerId))
  );
  if (scheduleSnapshot.empty) {
    return;
  }

  const schedules = scheduleSnapshot.docs.map(mapPaymentScheduleDoc);
  const targetSchedule =
    (propertyId
      ? schedules.find((schedule) => schedule.propertyId === propertyId)
      : null) ??
    schedules.sort((left, right) => {
      const leftTime = left.updatedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
      const rightTime = right.updatedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
      return rightTime - leftTime;
    })[0];

  if (!targetSchedule) {
    return;
  }

  const transactionSnapshot = await getDocs(
    query(collection(db, "transactions"), where("customerId", "==", customerId))
  );
  const scheduleTransactions = transactionSnapshot.docs
    .map(mapFinancialTransactionDoc)
    .filter(
      (transaction) =>
        transaction.status === "completed" && transaction.propertyId === targetSchedule.propertyId
    );
  const amountAlreadyPaid = roundCurrency(
    Math.max(0, scheduleTransactions.reduce((sum, transaction) => sum + transaction.amount, 0))
  );
  const reconciliation = applyPaidAmountToSchedule(
    targetSchedule.payments,
    paidTowardPeriods(amountAlreadyPaid, targetSchedule)
  );

  await updateDoc(doc(db, "paymentSchedules", targetSchedule.id), {
    payments: reconciliation.payments,
    amountAlreadyPaid,
    updatedAt: serverTimestamp(),
  });

  await setDoc(
    doc(db, "accountBalances", customerId),
    {
      customerId,
      totalDue: reconciliation.totalDue,
      monthlyDue: reconciliation.monthlyDue,
      nextPaymentDate: reconciliation.nextPaymentDate,
      paymentScheduleId: targetSchedule.id,
      lastUpdated: serverTimestamp(),
    },
    { merge: true }
  );
}
