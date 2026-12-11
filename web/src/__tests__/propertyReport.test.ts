import { describe, expect, it } from 'vitest';
import { ALL_YEARS, filterListings, listingRows, lotsWithoutHouse, reportTotal, soldYears } from '@/lib/propertyReport';

const house = (id: string, status: string, price = 100) => ({ id, name: id, location: 'Malolos', type: 'House and Lot', price, status });
const lot = (id: string, status: string, propertyId: string | null = null) => ({
  id, block: 8, number: id, areaSqm: 100, pricePerSqm: 34000, status, propertyId,
});

describe('listingRows', () => {
  it('counts a lot carrying a house once, as the house', () => {
    const rows = listingRows([house('h1', 'Available')], [lot('1', 'available', 'h1'), lot('2', 'reserved')], []);
    expect(rows.map((row) => row.name)).toEqual(['h1', 'Block 8, Lot 2']);
    expect(rows[1]).toMatchObject({ type: 'Lot Only', price: 3400000, status: 'Reserved' });
  });

  it('keeps a lot whose linked house was deleted, and leaves out a withdrawn lot', () => {
    expect(lotsWithoutHouse([lot('1', 'available', 'gone'), lot('2', 'not-available')], [])).toHaveLength(1);
  });

  it('dates a sold house from its schedule, and a sold lot from its last change', () => {
    const rows = listingRows(
      [house('h1', 'Sold')],
      [{ ...lot('2', 'sold'), updatedAt: { toDate: () => new Date(2025, 5, 1) } }],
      [{ propertyId: 'h1', startDate: new Date(2026, 0, 15) }],
    );
    expect(rows.map((row) => row.soldYear)).toEqual([2026, 2025]);
  });

  it('leaves a sold year unknown rather than guessing', () => {
    expect(listingRows([house('h1', 'Sold')], [], [])[0].soldYear).toBeNull();
    expect(listingRows([house('h1', 'Available')], [], [{ propertyId: 'h1', startDate: new Date(2026, 0, 1) }])[0].soldYear).toBeNull();
  });
});

describe('filterListings', () => {
  const rows = listingRows(
    [house('a', 'Available', 10), house('s25', 'Sold', 20), house('s26', 'Sold', 30), house('undated', 'Sold', 40)],
    [],
    [{ propertyId: 's25', startDate: new Date(2025, 1, 1) }, { propertyId: 's26', startDate: new Date(2026, 1, 1) }],
  );

  it('filters by status', () => {
    expect(filterListings(rows, 'All listings', ALL_YEARS)).toHaveLength(4);
    expect(filterListings(rows, 'Available', '2025').map((row) => row.id)).toEqual(['a']);
    expect(filterListings(rows, 'Reserved', ALL_YEARS)).toEqual([]);
  });

  it('filters sold listings by year, and an undated one shows only under all years', () => {
    expect(filterListings(rows, 'Sold', '2025').map((row) => row.id)).toEqual(['s25']);
    expect(filterListings(rows, 'Sold', ALL_YEARS)).toHaveLength(3);
  });

  it('offers the years that exist, newest first, and totals the prices', () => {
    expect(soldYears(rows)).toEqual(['2026', '2025']);
    expect(reportTotal(rows)).toBe(100);
  });
});
