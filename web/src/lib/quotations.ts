import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { auth, db } from "./firebaseClient";
import { calculateAmortizationTotals } from "./financial";
import { createNotificationsForUids } from "./notifications";
import { QUOTATION_VALIDITY_DAYS } from "./quotationRules";
import { downPaymentPercent } from "./downPayment";

export type QuotationStatus = "sent" | "accepted" | "declined";

export type QuotationRecord = {
  id: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  propertyId: string;
  propertyName?: string;
  propertyType?: string;
  totalPrice: number;
  downPaymentPercentage: number;
  downPayment: number;
  loanAmount: number;
  interestRate: number;
  termMonths: number;
  estimatedMonthlyAmortization: number;
  estimatedTotalInterest: number;
  estimatedTotalPayable: number;
  notes?: string;
  status: QuotationStatus;
  validUntil: Date;
  convertedToScheduleId?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
  createdBy?: string;
  createdByName?: string;
  respondedAt?: Date | null;
};

export type CreateQuotationInput = {
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  propertyId: string;
  propertyName?: string;
  propertyType?: string;
  totalPrice: number;
  /** One of the two. The accountant's form sends the AMOUNT (team QA 2026-10-27, QC-15). */
  downPaymentPercentage?: number;
  downPaymentAmount?: number;
  interestRate: number;
  termMonths: number;
  notes?: string;
  createdBy?: string;
  createdByName?: string;
};

// Lives in ./quotationRules (pure) so Philip's server-side corpus can state it; re-exported here.
export { QUOTATION_VALIDITY_DAYS };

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

export const mapQuotationDoc = (
  snapshot: Pick<QueryDocumentSnapshot<DocumentData, DocumentData>, "id" | "data">
): QuotationRecord => {
  const data = snapshot.data({ serverTimestamps: 'estimate' });
  return {
    id: snapshot.id,
    customerId: String(data.customerId ?? ""),
    customerName: typeof data.customerName === "string" ? data.customerName : undefined,
    customerEmail: typeof data.customerEmail === "string" ? data.customerEmail : undefined,
    propertyId: String(data.propertyId ?? ""),
    propertyName: typeof data.propertyName === "string" ? data.propertyName : undefined,
    propertyType: typeof data.propertyType === "string" ? data.propertyType : undefined,
    totalPrice: Number(data.totalPrice ?? 0),
    downPaymentPercentage: Number(data.downPaymentPercentage ?? 0),
    downPayment: Number(data.downPayment ?? 0),
    loanAmount: Number(data.loanAmount ?? 0),
    interestRate: Number(data.interestRate ?? 0),
    termMonths: Number(data.termMonths ?? 0),
    estimatedMonthlyAmortization: Number(data.estimatedMonthlyAmortization ?? 0),
    estimatedTotalInterest: Number(data.estimatedTotalInterest ?? 0),
    estimatedTotalPayable: Number(data.estimatedTotalPayable ?? 0),
    notes: typeof data.notes === "string" ? data.notes : undefined,
    status: (data.status as QuotationStatus) ?? "sent",
    validUntil: coerceDate(data.validUntil) ?? new Date(),
    convertedToScheduleId:
      typeof data.convertedToScheduleId === "string" ? data.convertedToScheduleId : null,
    createdAt: coerceDate(data.createdAt),
    updatedAt: coerceDate(data.updatedAt),
    createdBy: typeof data.createdBy === "string" ? data.createdBy : undefined,
    createdByName: typeof data.createdByName === "string" ? data.createdByName : undefined,
    respondedAt: coerceDate(data.respondedAt) ?? null,
  };
};

export function isQuotationExpired(quotation: QuotationRecord, now: Date = new Date()): boolean {
  if (quotation.status !== "sent") return false;
  return quotation.validUntil.getTime() < now.getTime();
}

export function canRespondToQuotation(
  quotation: QuotationRecord,
  now: Date = new Date()
): { ok: true } | { ok: false; reason: string } {
  if (quotation.status !== "sent") {
    return { ok: false, reason: "This quotation has already been responded to." };
  }
  if (quotation.validUntil.getTime() < now.getTime()) {
    return { ok: false, reason: "This quotation has expired." };
  }
  return { ok: true };
}

export function buildScheduleInputFromQuotation(quotation: QuotationRecord): {
  clientId: string;
  propertyId: string;
  downPaymentAmount: string;
  interestRate: string;
  termMonths: string;
  startDate: string;
} {
  return {
    clientId: quotation.customerId,
    propertyId: quotation.propertyId,
    // The schedule form takes the down payment as an amount (team QA 2026-10-26).
    downPaymentAmount: String(quotation.downPayment),
    interestRate: String(quotation.interestRate),
    termMonths: String(quotation.termMonths),
    startDate: new Date().toISOString().split("T")[0],
  };
}

export async function createQuotation(input: CreateQuotationInput): Promise<string> {
  if (!input.customerId) throw new Error("Customer is required.");
  if (!input.propertyId) throw new Error("Property is required.");
  if (!Number.isFinite(input.totalPrice) || input.totalPrice <= 0) {
    throw new Error("Total price must be a positive number.");
  }
  const interestRate = Number(input.interestRate);
  const termMonths = Number(input.termMonths);
  const amount = input.downPaymentAmount;
  if (amount !== undefined && (!Number.isFinite(amount) || amount < 0 || amount > input.totalPrice)) {
    throw new Error("Down payment must be from zero up to the property price.");
  }
  const downPaymentPercentage =
    amount !== undefined ? (downPaymentPercent(amount, input.totalPrice) ?? 0) : Number(input.downPaymentPercentage);
  if (!Number.isFinite(downPaymentPercentage) || downPaymentPercentage < 0 || downPaymentPercentage > 100) {
    throw new Error("Down payment percentage must be between 0 and 100.");
  }
  if (!Number.isFinite(interestRate) || interestRate < 0) {
    throw new Error("Interest rate must be zero or higher.");
  }
  if (!Number.isFinite(termMonths) || termMonths <= 0) {
    throw new Error("Term must be greater than zero.");
  }

  const downPayment = roundCurrency(amount !== undefined ? amount : input.totalPrice * (downPaymentPercentage / 100));
  const loanAmount = roundCurrency(input.totalPrice - downPayment);
  // The schedule's own arithmetic, so the estimate equals the schedule an acceptance creates.
  const {
    monthlyPayment: estimatedMonthlyAmortization,
    totalInterest: estimatedTotalInterest,
    totalPayable: estimatedTotalPayable,
  } = calculateAmortizationTotals(loanAmount, interestRate, termMonths);

  const validUntil = new Date();
  validUntil.setDate(validUntil.getDate() + QUOTATION_VALIDITY_DAYS);

  const quotationRef = doc(collection(db, "quotations"));
  await setDoc(quotationRef, {
    customerId: input.customerId,
    customerName: input.customerName ?? "",
    customerEmail: input.customerEmail ?? "",
    propertyId: input.propertyId,
    propertyName: input.propertyName ?? "",
    propertyType: input.propertyType ?? "",
    totalPrice: roundCurrency(input.totalPrice),
    downPaymentPercentage,
    downPayment,
    loanAmount,
    interestRate,
    termMonths,
    estimatedMonthlyAmortization,
    estimatedTotalInterest,
    estimatedTotalPayable,
    notes: input.notes ?? "",
    status: "sent",
    validUntil,
    convertedToScheduleId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: input.createdBy ?? null,
    createdByName: input.createdByName ?? null,
    respondedAt: null,
  });

  try {
    await createNotificationsForUids([input.customerId], {
      type: "financial",
      title: "New Price Quotation",
      message: `${input.createdByName ?? "Your accountant"} sent you a quotation for ${
        input.propertyName ?? "a property"
      }.`,
      relatedId: quotationRef.id,
    });
  } catch (notifyError) {
    console.warn("[quotations] Failed to notify customer of new quotation:", notifyError);
  }

  return quotationRef.id;
}

export async function respondToQuotation(
  quotationId: string,
  status: "accepted" | "declined"
): Promise<void> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error("Not authenticated.");
  const res = await fetch("/api/respond-quotation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken, quotationId, status }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as { error?: string });
    throw new Error(body.error ?? "Failed to respond to quotation.");
  }
}
