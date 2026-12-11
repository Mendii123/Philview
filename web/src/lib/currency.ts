// Philview is a Philippine company — every price/balance in the app is denominated in PHP by
// default. Both env vars can be overridden per deployment (e.g. a future non-PH market) so the
// whole site's currency changes from one place instead of touching every call site.
const DEFAULT_LOCALE = 'en-PH';
const DEFAULT_CURRENCY_CODE = 'PHP';

export const CURRENCY_LOCALE = process.env.NEXT_PUBLIC_CURRENCY_LOCALE || DEFAULT_LOCALE;
export const CURRENCY_CODE = process.env.NEXT_PUBLIC_CURRENCY_CODE || DEFAULT_CURRENCY_CODE;

/**
 * Always two decimals (respondent feedback 2026-10-27, item 11, Ken Ryan Calvez): "PHP 70.70", never
 * "PHP 70.7"; "PHP 0.00", never "PHP 0". Every amount on the site goes through here, so tables, cards,
 * charts and the printed quotation agree.
 */
export function formatCurrency(value: number): string {
  return `${CURRENCY_CODE} ${value.toLocaleString(CURRENCY_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function currencySymbol(): string {
  const parts = new Intl.NumberFormat(CURRENCY_LOCALE, {
    style: 'currency',
    currency: CURRENCY_CODE,
  }).formatToParts(0);
  return parts.find((part) => part.type === 'currency')?.value ?? CURRENCY_CODE;
}

/**
 * A listing's price for a customer: 0 means none was published, never "PHP 0.00" (Philip's
 * `publishedPrice()` reads it the same way). Mirrored on Android (util/Formatters.kt), same literal.
 */
export function formatListingPrice(price: number): string {
  return price > 0 ? formatCurrency(price) : 'Price not published';
}
