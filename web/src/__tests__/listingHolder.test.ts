import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeHolder, findListingHolder, howToFree, isOfferableTo } from '@/lib/listingHolder';

/**
 * Team QA 2026-10-27 (QC-11): a house was hand-set Available while a customer still held it, and the
 * accountant's next record failed with "another customer" and no name.
 */
describe('findListingHolder', () => {
  const schedules = [{ propertyId: 'tierra', customerId: 'lumen', customerName: 'Lumen Clifford' }];
  const transactions = [
    { propertyId: 'oakwood', customerId: 'cj', customerName: 'cj peniano', type: 'payment' },
    { propertyId: 'oakwood', customerId: 'old', customerName: 'Old Buyer', type: 'reservation', releasedAt: '2026-10-26' },
    { propertyId: 'villa', customerId: 'x', customerName: 'X', type: 'refund' },
  ];

  it('names a schedule holder first', () => {
    expect(findListingHolder('tierra', null, schedules, transactions)).toEqual({ customerId: 'lumen', customerName: 'Lumen Clifford', via: 'schedule' });
  });

  it('a payment or reservation row holds it; a released row or a refund does not', () => {
    expect(findListingHolder('oakwood', null, schedules, transactions)?.customerName).toBe('cj peniano');
    expect(findListingHolder('villa', null, schedules, transactions)).toBeNull();
  });

  it('the customer asking is never their own blocker', () => {
    expect(findListingHolder('tierra', 'lumen', schedules, transactions)).toBeNull();
  });

  it('says who, through what, and what frees it', () => {
    const holder = findListingHolder('tierra', null, schedules, transactions)!;
    expect(describeHolder(holder)).toBe('Held by Lumen Clifford through a payment schedule.');
    expect(howToFree(holder)).toMatch(/Unlink/);
    // Team QA 2026-10-27 (batch 5, QE-1): a reservation or payment hold now has its own release.
    expect(howToFree({ customerId: 'a', via: 'reservation' })).toBe('To free it, use Cancel reservation in Property Pricing.');
    expect(describeHolder({ customerId: 'a', via: 'reservation' })).toBe('Held by another customer through a reservation.');
  });

  it('the accountant cannot hand-set a held house Available, and sees who holds it', () => {
    const accountant = readFileSync(join(process.cwd(), 'src/components/dashboards/AccountantDashboard.tsx'), 'utf8');
    expect(accountant).toMatch(/<SelectItem value="Available" disabled=\{Boolean\(propertyHolders\.get\(property\.id\)\)\}>/);
    expect(accountant).toMatch(/holder && editingPropertyData\.status === 'Available'/);
    // Create Schedule and Issue Quotation offer only houses nobody else holds.
    expect(accountant).toMatch(/findListingHolder\(property\.id, scheduleForm\.clientId \|\| null,/);
    expect(accountant).toMatch(/findListingHolder\(property\.id, quotationForm\.clientId \|\| null,/);
  });

  it('Record Financial Transaction offers only houses this customer may be recorded on (team QA 2026-10-27, batch 5, QE-3)', () => {
    const sched = [{ customerId: 'lumen', propertyId: 'tierra' }];
    const tx = [
      { customerId: 'ernest', propertyId: 'malolos2', type: 'payment' },
      { customerId: 'old', propertyId: 'freed', type: 'reservation', releasedAt: '2026-10-27' },
    ];
    const offer = (id: string, status: string, who: string | null) => isOfferableTo({ id, status }, who, sched, tx);
    expect(offer('summerfield', 'Available', null)).toBe(true);
    expect(offer('freed', 'Available', 'someone')).toBe(true);
    // Another customer's hold, whatever the status says.
    expect(offer('tierra', 'Available', 'ernest')).toBe(false);
    expect(offer('malolos2', 'Reserved', null)).toBe(false);
    // The holder keeps their own house.
    expect(offer('malolos2', 'Reserved', 'ernest')).toBe(true);
    expect(offer('tierra', 'Sold', 'lumen')).toBe(true);
    // Marked Sold by hand, held by nobody: closed.
    expect(offer('hand-sold', 'Sold', 'ernest')).toBe(false);
    const accountant = readFileSync(join(process.cwd(), 'src/components/dashboards/AccountantDashboard.tsx'), 'utf8');
    expect(accountant).toMatch(/isOfferableTo\(property, transactionForm\.clientId \|\| null,/);
  });

  it('the customer-facing quotation refusal never names the holder', () => {
    const route = readFileSync(join(process.cwd(), 'src/app/api/respond-quotation/route.ts'), 'utf8');
    expect(route).not.toMatch(/describeHolder|heldRefusal|holder\.customerName/);
  });
});
