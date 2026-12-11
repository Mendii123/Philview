import { describe, expect, it } from 'vitest';
import { formatCurrency, formatListingPrice } from '@/lib/currency';

describe('formatListingPrice', () => {
  it('shows a published price as money, and says so when there is none', () => {
    expect(formatListingPrice(12_520_000)).toBe(formatCurrency(12_520_000));
    expect(formatListingPrice(0)).toBe('Price not published');
    expect(formatListingPrice(-1)).toBe('Price not published');
  });
});
