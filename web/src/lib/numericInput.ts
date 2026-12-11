/**
 * Keeps a typed amount numeric (team QA 2026-10-27, batch 5: the loan calculator took "asdasd").
 * Drops everything but digits and the first decimal point (commas included), then trims the whole
 * part to `maxIntegerDigits` and the fraction to `maxDecimals` (0 = whole numbers only). Applied on
 * every keystroke, so the field can never hold text; an empty result stays empty.
 */
export function decimalInput(raw: string, opts: { maxIntegerDigits: number; maxDecimals: number }): string {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  const whole = (dot === -1 ? cleaned : cleaned.slice(0, dot)).slice(0, opts.maxIntegerDigits);
  if (dot === -1 || opts.maxDecimals === 0) return whole;
  const fraction = cleaned.slice(dot + 1).replace(/\./g, '').slice(0, opts.maxDecimals);
  return `${whole}.${fraction}`;
}
