/**
 * One buyer per house (Bench, 2026-10-25, QA-8). A house is TAKEN once its status is not Available
 * (Reserved or Sold) or a customer already has a reservation, payment or payment schedule on it.
 * Every other customer then sees only its photo, name and status, with TAKEN_LISTING_NOTICE: no
 * price, specs, 3D, booking or inquiry. The holder keeps the full listing. Staff are unaffected.
 * Mirrored in Android `util/ListingAccess.kt`; the server half is `/api/approve-pending`
 * (`otherHolderOf`), `/api/respond-quotation` and the `firestore.rules` appointment create check.
 */
export const TAKEN_LISTING_NOTICE =
  'This property is no longer available. For details, contact the Philstar office.';

/** The transaction types that make a customer a house's holder (refunds and adjustments do not). */
export const HOLDING_TRANSACTION_TYPES: readonly string[] = ['reservation', 'payment'];

/** True when the listing is closed to this viewer: not Available, and not one the viewer holds. */
export function isListingRestricted(
  property: { id: string; status?: string },
  heldIds: ReadonlySet<string> = new Set(),
): boolean {
  return property.status !== 'Available' && !heldIds.has(property.id);
}

/**
 * True when this transaction makes its customer the house's holder. A transaction whose house was
 * unlinked for non-payment carries `releasedAt` (team QA 2026-10-26): it stays in the ledger as
 * history but no longer holds the house.
 */
export function isHoldingTransaction(t: { propertyId?: string | null; type?: string; releasedAt?: unknown }): boolean {
  return !!t.propertyId && HOLDING_TRANSACTION_TYPES.includes(t.type ?? '') && !t.releasedAt;
}

/** The houses a customer holds, from their own schedules and transactions. */
export function heldPropertyIds(
  schedules: ReadonlyArray<{ propertyId?: string | null }>,
  transactions: ReadonlyArray<{ propertyId?: string | null; type?: string; releasedAt?: unknown }>,
): Set<string> {
  const ids = new Set<string>();
  for (const s of schedules) if (s.propertyId) ids.add(s.propertyId);
  for (const t of transactions) if (isHoldingTransaction(t)) ids.add(t.propertyId!);
  return ids;
}
