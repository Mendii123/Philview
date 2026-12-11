import { findListingHolder, type ListingHolder } from './listingHolder';

/**
 * One buyer per house (Bench, 2026-10-25): the customer other than `customerId` who already holds
 * the house through a payment schedule or a reservation/payment transaction (`listingAccess.ts`), or
 * null. Returns WHO since team QA 2026-10-27 (QC-11), so a staff refusal can name them; a
 * customer-facing caller must use it as a yes/no only.
 */
export async function otherHolderOf(db: FirebaseFirestore.Firestore, propertyId: string, customerId: string): Promise<ListingHolder | null> {
  const [schedules, transactions] = await Promise.all([
    db.collection('paymentSchedules').where('propertyId', '==', propertyId).get(),
    db.collection('transactions').where('propertyId', '==', propertyId).get(),
  ]);
  return findListingHolder(
    propertyId,
    customerId,
    schedules.docs.map((d) => d.data()),
    transactions.docs.map((d) => d.data()),
  );
}
