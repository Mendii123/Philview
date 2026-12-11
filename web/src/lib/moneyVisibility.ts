import { useSyncExternalStore } from 'react';
import { CURRENCY_CODE, formatCurrency } from './currency';

/**
 * Amounts hidden by default (respondent feedback 2026-10-27, item 10, Ken Ryan Calvez): a signed-in
 * page shows "PHP ******" until the eye button in the header reveals them, so a balance is not read
 * over someone's shoulder. One switch for the whole portal, remembered for this browser tab only
 * (sessionStorage), and hidden again at sign-out, so the next person at the computer starts hidden.
 *
 * What it covers: the dashboards' money (balances, ledgers, schedules, quotations, dues). What it does
 * not: public listing prices (marketing information on every public page) and printed quotations (a
 * printout of stars is useless). Those keep calling `formatCurrency` directly.
 */
const STORAGE_KEY = 'philview-show-amounts';
export const MASKED_AMOUNT = `${CURRENCY_CODE} ******`;

const listeners = new Set<() => void>();
let shown: boolean | null = null;

function readShown(): boolean {
  if (shown !== null) return shown;
  try {
    shown = typeof window !== 'undefined' && window.sessionStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    shown = false;
  }
  return shown;
}

function setShown(next: boolean): void {
  shown = next;
  try {
    if (next) window.sessionStorage.setItem(STORAGE_KEY, '1');
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked (private window): the switch still works for this page view.
  }
  listeners.forEach((listener) => listener());
}

export const toggleAmountsShown = () => setShown(!readShown());
/** Sign-out: the next person at this computer starts with amounts hidden. */
export const hideAmounts = () => setShown(false);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Whether amounts are shown. Hidden on the server and before hydration, never the other way round. */
export function useAmountsShown(): boolean {
  return useSyncExternalStore(subscribe, readShown, () => false);
}

/** The amount, or the mask while amounts are hidden. Pure, so the node suite pins it. */
export function formatMoney(value: number, isShown: boolean): string {
  return isShown ? formatCurrency(value) : MASKED_AMOUNT;
}

/** A money formatter that follows the header's eye switch: drop-in for `formatCurrency` on a dashboard. */
export function useMoneyFormatter(): (value: number) => string {
  const isShown = useAmountsShown();
  return (value: number) => formatMoney(value, isShown);
}
