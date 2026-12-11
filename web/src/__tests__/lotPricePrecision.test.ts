import { expect, it } from 'vitest';
import { lotTotalPrice } from '@/lib/lotPricing';

it('matches Android decimal-area and decimal-rate totals', () => {
  expect(lotTotalPrice({ areaSqm: 96.5, pricePerSqm: 34000.5 })).toBe(3_281_048.25);
  expect(lotTotalPrice({ areaSqm: 96.5, pricePerSqm: null })).toBe(3_281_000);
});
it('rejects unusable area and falls back from invalid rates', () => {
  for (const areaSqm of [null, 0, -1, NaN, Infinity, Number.MAX_VALUE]) expect(lotTotalPrice({ areaSqm, pricePerSqm: null })).toBeNull();
  expect(lotTotalPrice({ areaSqm: 1, pricePerSqm: NaN })).toBe(34000);
});
