import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareRows, MAX_COMPARE, toggleCompare } from '@/lib/propertyCompare';
import { decimalInput } from '@/lib/numericInput';
import type { Property } from '@/components/data/mockData';

// CRLF -> LF: a Windows checkout has CRLF, and the multi-line source pins below are written with \n.
const source = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), 'utf8').replace(/\r\n/g, '\n');

const listing = (over: Partial<Property>): Property => ({
  id: 'p', name: 'House', location: 'Malolos Heights', coordinates: { lat: 0, lng: 0 }, price: 1_000_000,
  type: 'House and Lot', status: 'Available', description: '', image: '', features: [], ...over,
});

/** Respondent feedback 2026-10-27 (Mark Jayson Diaz): items 14 and 15. */
describe('property comparison (item 14)', () => {
  it('adds, removes and stops at three', () => {
    let ids: string[] = [];
    for (const id of ['a', 'b', 'c', 'd']) ids = toggleCompare(ids, id);
    expect(MAX_COMPARE).toBe(3);
    expect(ids).toEqual(['a', 'b', 'c']);
    expect(toggleCompare(ids, 'b')).toEqual(['a', 'c']);
  });

  it('one row per attribute, one cell per listing, missing figures shown as a dash', () => {
    const rows = compareRows([
      listing({ id: 'a', name: 'Tierra Vista', price: 12_520_000, floorArea: 120, lotArea: 150, bedrooms: 3 }),
      listing({ id: 'b', name: 'Villa Hasen', price: 13_040_000 }),
    ]);
    const row = (label: string) => rows.find((r) => r.label === label)!.values;
    expect(row('Price')).toEqual(['PHP 12,520,000.00', 'PHP 13,040,000.00']);
    expect(row('Floor area')).toEqual(['120 sqm', '—']);
    expect(row('Price per sqm of floor area')).toEqual(['PHP 104,333.33', '—']);
    expect(row('Bedrooms')).toEqual(['3', '—']);
  });

  it('both list views offer the tick, and a taken listing is never compared', () => {
    const page = source('src/components/PropertiesPage.tsx');
    expect(page).toMatch(/<PropertySchedule[\s\S]*?onToggleCompare=\{handleToggleCompare\}/);
    expect(page).toMatch(/<PropertyCard[\s\S]*?onToggleCompare=\{handleToggleCompare\}/);
    expect(page).toMatch(/!!p && !isListingRestricted\(p\)/);
    const schedule = source('src/components/PropertySchedule.tsx');
    expect(schedule).toMatch(/taken \? null : compareTick\(property, 'table'\)/);
    expect(schedule).toMatch(/!taken && onToggleCompare \? [\s\S]*?compareTick\(property, 'list'\)/);
  });
});

describe('loan calculator (item 15)', () => {
  it('sits on every full listing (not the Buyer\'s Guide, QF-3), using the schedules\' own arithmetic', () => {
    expect(source('src/components/PropertyDetailPage.tsx')).toContain('<LoanCalculator price={property.price} />');
    expect(source('src/components/BuyersGuidePage.tsx')).not.toContain('<LoanCalculator');
    const calculator = source('src/components/LoanCalculator.tsx');
    expect(calculator).toMatch(/paymentPlanPreview\(/);
    // It quotes no rate or down payment of its own: Philstar's terms come from its accountant.
    expect(calculator).toMatch(/const \[rateInput, setRateInput\] = useState\(''\)/);
    expect(calculator).toMatch(/const \[downInput, setDownInput\] = useState\(''\)/);
  });
});

describe('loan calculator fields take numbers only (team QA 2026-10-27, batch 5)', () => {
  const money = { maxIntegerDigits: 12, maxDecimals: 2 };

  it('drops letters, commas and a second point, and caps the digits', () => {
    expect(decimalInput('asdasd', money)).toBe('');
    expect(decimalInput('1,250,000.50', money)).toBe('1250000.50');
    expect(decimalInput('12a3.4.5', money)).toBe('123.45');
    expect(decimalInput('1209000055555234', money)).toBe('120900005555');
    expect(decimalInput('7.125', { maxIntegerDigits: 3, maxDecimals: 2 })).toBe('7.12');
    expect(decimalInput('123', { maxIntegerDigits: 2, maxDecimals: 0 })).toBe('12');
    expect(decimalInput('2.5', { maxIntegerDigits: 2, maxDecimals: 0 })).toBe('2');
    expect(decimalInput('12.', money)).toBe('12.');
  });

  it('every field goes through it, and a listing\'s price is read-only', () => {
    const calculator = source('src/components/LoanCalculator.tsx');
    expect(calculator).toMatch(/onChange=\{\(e\) => set\(decimalInput\(e\.target\.value, limits\)\)\}/);
    expect(calculator).not.toMatch(/onChange=\{\(e\) => set\(e\.target\.value\)\}/);
    expect(calculator).toMatch(/fixedPrice !== null \? \(/);
    expect(calculator).toMatch(/useState\(''\);\n  const \[downInput/);
  });
});
