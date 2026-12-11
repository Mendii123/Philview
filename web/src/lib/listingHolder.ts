import { heldPropertyIds, isHoldingTransaction } from './listingAccess';

/**
 * WHO holds a house, for staff (team QA 2026-10-27, QC-11). `listingAccess.ts` answers whether a
 * customer may see a listing; staff also need the name, because a house hand-set to Available while
 * a customer still held it made the accountant's next record fail with "another customer" and no way
 * to tell who. Staff-only: never shown to a customer (`/api/respond-quotation` keeps its plain refusal).
 */
export type ListingHolder = {
  customerId: string;
  customerName?: string;
  via: 'schedule' | 'reservation' | 'payment';
};

type HolderSchedule = { propertyId?: string | null; customerId?: string; customerName?: string };
type HolderTransaction = {
  propertyId?: string | null;
  customerId?: string;
  customerName?: string;
  type?: string;
  releasedAt?: unknown;
};

/**
 * The first customer other than `exceptCustomerId` who holds `propertyId`: a payment schedule first
 * (the stronger hold), then a reservation or payment row that was not released by an unlink.
 * Pass `null` to ask who holds it at all.
 */
export function findListingHolder(
  propertyId: string,
  exceptCustomerId: string | null,
  schedules: ReadonlyArray<HolderSchedule>,
  transactions: ReadonlyArray<HolderTransaction>,
): ListingHolder | null {
  const other = (customerId?: string) => !!customerId && customerId !== exceptCustomerId;
  const schedule = schedules.find((s) => s.propertyId === propertyId && other(s.customerId));
  if (schedule) return { customerId: schedule.customerId!, customerName: schedule.customerName, via: 'schedule' };
  const row = transactions.find((t) => t.propertyId === propertyId && other(t.customerId) && isHoldingTransaction(t));
  if (row) return { customerId: row.customerId!, customerName: row.customerName, via: row.type === 'reservation' ? 'reservation' : 'payment' };
  return null;
}

const VIA_TEXT: Record<ListingHolder['via'], string> = {
  schedule: 'a payment schedule',
  reservation: 'a reservation',
  payment: 'a recorded payment',
};

/** "Held by Lumen Clifford through a payment schedule." */
export function describeHolder(holder: ListingHolder): string {
  return `Held by ${holder.customerName?.trim() || 'another customer'} through ${VIA_TEXT[holder.via]}.`;
}

/**
 * What frees it: a schedule has Unlink on the customer's Linked Schedules; a reservation or payment
 * alone has Cancel reservation in Property Pricing (team QA 2026-10-27, batch 5, QE-1).
 */
export function howToFree(holder: ListingHolder): string {
  return holder.via === 'schedule'
    ? "To free it, use Unlink on that customer's Linked Schedules."
    : 'To free it, use Cancel reservation in Property Pricing.';
}

/**
 * May a transaction for `customerId` (or for nobody yet) name this house? Team QA 2026-10-27
 * (batch 5, QE-3): Record Financial Transaction offered every house, Reserved and Sold included.
 * Not when another customer holds it, nor when it is marked Reserved or Sold and this customer does
 * not hold it: the same two refusals `/api/approve-pending` makes for a reservation or payment.
 */
export function isOfferableTo(
  property: { id: string; status?: string },
  customerId: string | null,
  schedules: ReadonlyArray<HolderSchedule>,
  transactions: ReadonlyArray<HolderTransaction>,
): boolean {
  if (findListingHolder(property.id, customerId, schedules, transactions)) return false;
  if (!property.status || property.status === 'Available') return true;
  if (!customerId) return false;
  return heldPropertyIds(
    schedules.filter((s) => s.customerId === customerId),
    transactions.filter((t) => t.customerId === customerId),
  ).has(property.id);
}
