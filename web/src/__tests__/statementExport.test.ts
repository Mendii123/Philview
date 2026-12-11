import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildStatement, exportStamp, statementOverview } from '@/lib/statement';
import type { FinancialTransactionRecord, PaymentScheduleRecord } from '@/lib/financial';

const source = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), 'utf8');

const tx = (over: Partial<FinancialTransactionRecord>): FinancialTransactionRecord => ({
  id: 't', customerId: 'c', type: 'payment', amount: 1000, description: 'Monthly payment', status: 'completed',
  balanceBefore: 0, balanceAfter: 0, recordedDate: '2026-10-01', ...over,
});

/** Respondent feedback 2026-10-27 (Ken Ryan Calvez), item 19: PDF export with re-auth and a watermark. */
describe('account statement', () => {
  it('summarises the balance, lists completed rows oldest first, refunds negative, two decimals', () => {
    const statement = buildStatement({
      customerName: 'Lumen Clifford',
      balance: { customerId: 'c', availableBalance: 744461.4, reservedAmount: 0, totalPaid: 0, totalDue: 0, monthlyDue: 0, nextPaymentDate: null },
      transactions: [
        tx({ id: 'b', recordedDate: '2026-10-20', amount: 500, type: 'refund', description: 'Refund' }),
        tx({ id: 'a', recordedDate: '2026-10-02', referenceNumber: 'REF-1' }),
        tx({ id: 'x', status: 'cancelled', recordedDate: '2026-10-05' }),
      ],
      schedules: [{ propertyName: 'Tierra Vista', monthlyAmortization: 189014.28, termMonths: 60, totalAmountPayable: 11340856.54 } as PaymentScheduleRecord],
    });
    expect(statement.summary[0]).toEqual({ label: 'Available balance', value: 'PHP 744,461.40' });
    expect(statement.summary.find((r) => r.label === 'Next payment date')?.value).toBe('—');
    expect(statement.transactions.map((t) => t.amount)).toEqual(['PHP 1,000.00', 'PHP -500.00']);
    expect(statement.transactions[0].reference).toBe('REF-1');
    expect(statement.schedules[0]).toEqual({ property: 'Tierra Vista', monthly: 'PHP 189,014.28', term: '60 months', totalPayable: 'PHP 11,340,856.54' });
  });

  it('the watermark names the user and the Philippine time', () => {
    const stamp = exportStamp('Demo Accountant', new Date('2026-10-27T04:05:00Z'));
    expect(stamp).toMatch(/^Exported by Demo Accountant on Oct 27, 2026, 12:05/);
    expect(stamp).toMatch(/\(PHT\)$/);
  });

  it('export always goes through the re-auth dialog, on both screens', () => {
    const button = source('src/components/ExportStatementButton.tsx');
    expect(button).toMatch(/onConfirmed=\{\(\) =>\s*setPrinting/);
    expect(button).not.toMatch(/onClick=\{\(\) => setPrinting/);
    expect(source('src/components/ReauthDialog.tsx')).toMatch(/reauthenticateWithCredential\(user, EmailAuthProvider\.credential/);
    expect(source('src/components/dashboards/ClientDashboard.tsx')).toContain('<ExportStatementButton');
    expect(source('src/components/dashboards/AccountantDashboard.tsx')).toContain('<ExportStatementButton');
    expect(source('src/app/globals.css')).toMatch(/body\[data-printing='statement'\] #statement-print-root/);
  });
});

describe('statementOverview', () => {
  it('gives one line per customer, in order', () => {
    const one = (customerName: string, totalPaid: number) =>
      buildStatement({
        customerName,
        balance: { totalPaid } as Parameters<typeof buildStatement>[0]['balance'],
        transactions: [],
        schedules: [],
      });
    const rows = statementOverview([one('Ana', 100), one('Ben', 0)]);
    expect(rows.map((row) => row.customerName)).toEqual(['Ana', 'Ben']);
    expect(rows[0].totalPaid).toContain('100');
    expect(rows[1].availableBalance).toContain('0');
  });
});
