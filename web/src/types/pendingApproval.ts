import type { CreateFinancialTransactionInput, CreatePaymentScheduleInput } from '@/lib/financial';

export type PendingApprovalType =
  | 'financial_transaction'
  | 'payment_schedule'
  | 'property_listing'
  | 'staff_account'
  | 'schedule_cancellation'
  | 'property_transfer'
  | 'reservation_cancellation'
  | 'transaction_void';

/**
 * Team QA batch 6 (QF-11, Bench: "void + re-record"): void one recorded transaction. The row stays in
 * the ledger marked `voided`, its exact effect on the balance is reversed, and a hold it gave is
 * released. An edit is a void plus a new, corrected transaction.
 */
export interface TransactionVoidData {
  transactionId: string;
  customerId: string;
  customerName?: string;
  propertyId?: string | null;
  propertyName?: string | null;
  /** The row's type and signed amount, copied for the activity record and the notices. */
  transactionType: string;
  amount: number;
  reason: string;
}

/**
 * Team QA 2026-10-27 (batch 5, QE-1): cancel a customer's reservation (or payment hold) on a house
 * that has NO payment schedule, so the house is Available again. The sibling of
 * `schedule_cancellation`: the customer's rows for the house stay in the ledger stamped `releasedAt`
 * and balances are untouched. A house with a schedule is freed with Unlink instead.
 */
export interface ReservationCancellationData {
  customerId: string;
  customerName?: string;
  propertyId: string;
  propertyName?: string;
  reason?: string;
}

/**
 * Team QA 2026-10-26 (Customer Financial Management): unlink a house for non-payment
 * (`schedule_cancellation`) or move it with its schedule and payments to another customer
 * (`property_transfer`, `toCustomer*` set). Carried out by `/api/approve-pending` like every
 * accountant record.
 */
export interface ScheduleChangeData {
  scheduleId: string;
  customerId: string;
  customerName?: string;
  propertyId: string;
  propertyName?: string;
  reason?: string;
  toCustomerId?: string;
  toCustomerName?: string;
  toCustomerEmail?: string;
}

export type PendingApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface PropertyListingData {
  propertyId: string;
  /**
   * The parcel this design was placed on, when the accountant created it by clicking a lot.
   *
   * **Written at APPROVAL time, not at submit.** A property listing is an SOD maker-checker item:
   * the `properties/` doc does not exist until an owner or director approves it, so marking
   * `lots/{lotId}.propertyId` any earlier would point a real parcel at a property that might never
   * exist -- and a rejection would leave the lot permanently claimed by nothing. See the
   * `property_listing` branch in `/api/approve-pending`.
   *
   * Null for a property created by clicking bare map or dragging the marker, which stays supported
   * for anything off-plan.
   */
  lotId?: string | null;
  name: string;
  location: string;
  type: string;
  status: string;
  price: number;
  description: string;
  features: string[];
  coordinates: { lat: number; lng: number };
  mapAddress: string;
  mapInput: string;
  googleMapsUrl: string;
  stories: number;
  arModels: Record<string, { url: string; label: string; scaleProfile: unknown }>;
  arModelUrl?: string;
  modelUrl?: string;
  glbUrl?: string;
  image: string;
  images?: string[];
  bedrooms?: number;
  bathrooms?: number;
  parkingSlots?: number;
  floorArea?: number;
  lotArea?: number;
  /** Default-rate land totals remain visibly indicative. */
  priceBasis?: 'lot-area-estimate' | 'parcel-rate';
  completionYear?: string;
  developer?: string;
  videoUrl?: string;
  paymentScheme?: string;
  tags?: string[];
}

export interface StaffAccountData {
  name: string;
  email: string;
  role: 'broker' | 'accountant' | 'marketing';
  /**
   * The personal inbox the new @philview.org address forwards to (src/lib/staffMailForward.ts).
   * Optional: requests submitted before forwarding existed have none and still approve.
   */
  forwardTo?: string;
}

export type PendingApprovalData =
  | { type: 'financial_transaction'; payload: CreateFinancialTransactionInput }
  | { type: 'payment_schedule'; payload: CreatePaymentScheduleInput }
  | { type: 'property_listing'; payload: PropertyListingData }
  | { type: 'staff_account'; payload: StaffAccountData };

export interface PendingApproval {
  id: string;
  type: PendingApprovalType;
  status: PendingApprovalStatus;
  submittedBy: string;
  submittedByName: string;
  submittedByRole: 'accountant' | 'director';
  submittedAt: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  summary: string;
  clientName?: string;
  data: Record<string, unknown>;
  /** True only while a claimed approve/reject request is executing; prevents a second concurrent request from double-executing the same pending item. */
  processing?: boolean;
}
