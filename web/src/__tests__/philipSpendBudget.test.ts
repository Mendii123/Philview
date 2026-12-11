import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MONTHLY_TEST_CALL_BUDGET,
  OVERRIDE_FLAG,
  callsSpent,
  checkBudget,
  monthKey,
  readLedger,
  reserveSpend,
} from '../../scripts/philip/spendBudget.mjs';

// Philip's test tools share the production Hugging Face key. In October 2026 they emptied the month's
// credit twice and live Philip fell back to basic mode; this cap is what stops a third time.
describe('the monthly budget on Philip test calls', () => {
  const ledgerFile = () => path.join(mkdtempSync(path.join(tmpdir(), 'philip-budget-')), 'ledger.json');
  const october = new Date('2026-10-20T03:00:00Z');

  it('allows a run that fits and refuses one that does not', () => {
    expect(checkBudget({ planned: 100, spent: 300, budget: 400 }).ok).toBe(true);
    const refused = checkBudget({ planned: 101, spent: 300, budget: 400 });
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain('REFUSED');
    expect(refused.message).toContain(OVERRIDE_FLAG);
  });

  it('lets an explicit override through and says what it spends', () => {
    const verdict = checkBudget({ planned: 300, spent: 300, budget: 400, override: true });
    expect(verdict.ok).toBe(true);
    expect(verdict.message).toContain('OVER BUDGET');
  });

  it('cannot fit a second full golden run on both routes in one month', () => {
    expect(checkBudget({ planned: 300, spent: 0 }).ok).toBe(true);
    expect(checkBudget({ planned: 300, spent: 300 }).ok).toBe(false);
    expect(MONTHLY_TEST_CALL_BUDGET).toBeLessThanOrEqual(600);
  });

  it('counts the reservation before the run and corrects it afterwards', () => {
    const file = ledgerFile();
    const spend = reserveSpend({ tool: 'eval:philip', label: 'a', planned: 100, file, now: october, budget: 400 });
    expect(callsSpent(readLedger(file), '2026-10')).toBe(100);
    spend.settle({ calls: 130, promptTokens: 700000, completionTokens: 20000 });
    expect(callsSpent(readLedger(file), '2026-10')).toBe(130);
  });

  it('refuses the run that would pass the cap and writes nothing for it', () => {
    const file = ledgerFile();
    reserveSpend({ tool: 'qa:philip', label: 'all', planned: 350, file, now: october, budget: 400 });
    const before = readFileSync(file, 'utf8');
    expect(() => reserveSpend({ tool: 'eval:philip', label: 'b', planned: 60, file, now: october, budget: 400 })).toThrow(/REFUSED/);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('starts a new month at zero', () => {
    const file = ledgerFile();
    reserveSpend({ tool: 'eval:philip', label: 'a', planned: 400, file, now: october, budget: 400 });
    expect(monthKey(new Date('2026-11-01T00:00:00Z'))).toBe('2026-11');
    expect(() => reserveSpend({ tool: 'eval:philip', label: 'b', planned: 300, file, now: new Date('2026-11-01T00:00:00Z'), budget: 400 })).not.toThrow();
  });

  it('stops on a ledger it cannot read instead of counting from zero', () => {
    const file = ledgerFile();
    writeFileSync(file, '{ not json');
    expect(() => reserveSpend({ tool: 'eval:philip', label: 'a', planned: 1, file, now: october })).toThrow();
  });

  it('is wired into both tools that spend the key', () => {
    const root = path.join(__dirname, '..', '..', 'scripts', 'philip');
    for (const tool of ['eval-philip.mjs', 'qa-philip.mjs']) {
      expect(readFileSync(path.join(root, tool), 'utf8'), tool).toContain('reserveSpend({');
    }
  });

  it('lets both tools run on the ZeroGPU Space, outside the paid budget (Q92)', () => {
    const root = path.join(__dirname, '..', '..', 'scripts', 'philip');
    for (const tool of ['eval-philip.mjs', 'qa-philip.mjs']) {
      const src = readFileSync(path.join(root, tool), 'utf8');
      expect(src, tool).toContain("'HF_ZEROGPU_TOKEN'");
      expect(src, tool).toMatch(/paid = [^;\n]*!\w+\.HF_ZEROGPU_TOKEN/);
    }
  });
});
