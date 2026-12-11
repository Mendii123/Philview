export interface SpendEntry {
  at: string;
  tool: string;
  label: string;
  calls: number;
  promptTokens?: number;
  completionTokens?: number;
  note: string;
}

export type SpendLedger = Record<string, SpendEntry[]>;

export const MONTHLY_TEST_CALL_BUDGET: number;
export const OVERRIDE_FLAG: string;
export const LEDGER_PATH: string;
export function monthKey(date?: Date): string;
export function readLedger(file?: string): SpendLedger;
export function callsSpent(ledger: SpendLedger, key: string): number;
export function checkBudget(input: { planned: number; spent: number; budget?: number; override?: boolean }): { ok: boolean; message: string };
export function reserveSpend(input: {
  tool: string;
  label: string;
  planned: number;
  override?: boolean;
  file?: string;
  now?: Date;
  budget?: number;
}): { message: string; settle(actual: { calls: number; promptTokens?: number; completionTokens?: number }): void };
