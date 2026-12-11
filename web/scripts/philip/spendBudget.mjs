// The monthly cap on model calls made by Philip's TEST tools (`npm run eval:philip`, `npm run qa:philip`).
//
// Both tools spend the PRODUCTION Hugging Face key: there is one key and no separate test budget. In
// October 2026 they made about 4,900 model calls in four days (27 M input tokens) and emptied the
// month's credit twice, so live Philip answered in basic mode on the website and in every APK. A
// written "check the balance first" did not stop it. The tools now count their own calls in a local
// ledger and refuse a run that would pass the cap.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Model calls the test tools may make in one calendar month. The month's included credit covered
 * roughly 1,400 calls at October 2026 prices, so this leaves most of it to customers. One full
 * golden run on both routes is 300 calls.
 */
export const MONTHLY_TEST_CALL_BUDGET = 400;

/** Passing this flag spends the customers' share. Only with Bench's go, given for that run. */
export const OVERRIDE_FLAG = '--over-budget';

// shortcut: a local, untracked file, so deleting eval/philip/results resets the count. Move it to a
// committed file if the tools are ever run from a second machine.
export const LEDGER_PATH = path.join(fileURLToPath(new URL('../..', import.meta.url)), 'eval/philip/results/spend-ledger.json');

/** Hugging Face resets the included credit with the calendar month (UTC). */
export function monthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

/** A ledger that cannot be parsed throws: an unreadable count must stop a run, not reset to zero. */
export function readLedger(file = LEDGER_PATH) {
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function callsSpent(ledger, key) {
  return (ledger[key] ?? []).reduce((sum, entry) => sum + entry.calls, 0);
}

export function checkBudget({ planned, spent, budget = MONTHLY_TEST_CALL_BUDGET, override = false }) {
  const line = `${spent} of ${budget} test calls used this month; this run needs at least ${planned}`;
  if (spent + planned <= budget) return { ok: true, message: `[philip-budget] ${line}.` };
  if (override) return { ok: true, message: `[philip-budget] OVER BUDGET (${OVERRIDE_FLAG}): ${line}. This spends the credit live Philip runs on.` };
  return {
    ok: false,
    message:
      `[philip-budget] REFUSED: ${line}.\n` +
      'The test tools share the production Hugging Face key, and an empty key puts live Philip into basic mode.\n' +
      `Run fewer items (--items, --limit, --only), wait for next month, or get Bench's go and pass ${OVERRIDE_FLAG}.`,
  };
}

function append(file, key, entry) {
  const ledger = readLedger(file);
  ledger[key] = [...(ledger[key] ?? []), entry];
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(ledger, null, 2)}\n`);
}

/**
 * Checks the month's budget and writes the planned calls down BEFORE the run, so a run that crashes
 * is still counted. `settle()` then corrects the entry to what the run really used.
 */
export function reserveSpend({ tool, label, planned, override = false, file = LEDGER_PATH, now = new Date(), budget = MONTHLY_TEST_CALL_BUDGET }) {
  const key = monthKey(now);
  const verdict = checkBudget({ planned, spent: callsSpent(readLedger(file), key), budget, override });
  if (!verdict.ok) throw new Error(verdict.message);
  append(file, key, { at: now.toISOString(), tool, label, calls: planned, note: 'reserved before the run' });
  return {
    message: verdict.message,
    settle({ calls, promptTokens, completionTokens }) {
      append(file, key, { at: new Date().toISOString(), tool, label, calls: calls - planned, promptTokens, completionTokens, note: 'actual minus reserved' });
    },
  };
}
