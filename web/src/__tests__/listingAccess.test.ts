import { describe, it, expect } from 'vitest';
import { heldPropertyIds, isListingRestricted, TAKEN_LISTING_NOTICE } from '@/lib/listingAccess';

describe('one buyer per house (listingAccess)', () => {
  it('restricts every status but Available, except for the holder', () => {
    expect(isListingRestricted({ id: 'a', status: 'Available' })).toBe(false);
    expect(isListingRestricted({ id: 'r', status: 'Reserved' })).toBe(true);
    expect(isListingRestricted({ id: 's', status: 'Sold' })).toBe(true);
    expect(isListingRestricted({ id: 'r', status: 'Reserved' }, new Set(['r']))).toBe(false);
  });

  it('a schedule, a reservation or a payment makes a holder; a refund or adjustment does not', () => {
    const ids = heldPropertyIds(
      [{ propertyId: 'sched' }, { propertyId: null }],
      [
        { propertyId: 'res', type: 'reservation' },
        { propertyId: 'pay', type: 'payment' },
        { propertyId: 'ref', type: 'refund' },
        { propertyId: 'adj', type: 'adjustment' },
      ],
    );
    expect([...ids].sort()).toEqual(['pay', 'res', 'sched']);
  });

  it('pins the notice text Android mirrors (util/ListingAccess.kt)', () => {
    expect(TAKEN_LISTING_NOTICE).toBe('This property is no longer available. For details, contact the Philstar office.');
  });
});
