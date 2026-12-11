import { formatCurrency } from './currency';
import type { AccountBalanceRecord } from './accountBalanceShape';
import type { FinancialTransactionRecord, PaymentScheduleRecord } from './financial';

/**
 * A customer's account statement for "Export PDF" (respondent feedback 2026-10-27, item 19, Ken Ryan
 * Calvez): what the balance page shows, as rows a print view can lay out. Pure, so the node suite pins
 * it. Amounts are always written out: a printed statement is a document, so the screen's hide-amounts
 * switch does not apply to it.
 */
export type Statement = {
  customerName: string;
  customerEmail?: string;
  summary: Array<{ label: string; value: string }>;
  schedules: Array<{ property: string; monthly: string; term: string; totalPayable: string }>;
  transactions: Array<{ date: string; description: string; property: string; type: string; amount: string; reference: string }>;
};

const day = (value?: Date | string | null): string => {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : '—';
  return new Intl.DateTimeFormat('en-PH', { year: 'numeric', month: 'short', day: '2-digit', timeZone: 'Asia/Manila' }).format(date);
};

const TYPE_LABEL: Record<string, string> = {
  payment: 'Payment',
  reservation: 'Reservation',
  refund: 'Refund',
  adjustment: 'Adjustment',
};

export function buildStatement(input: {
  customerName: string;
  customerEmail?: string;
  balance: AccountBalanceRecord | null;
  transactions: readonly FinancialTransactionRecord[];
  schedules: readonly PaymentScheduleRecord[];
}): Statement {
  const b = input.balance;
  const money = (value?: number) => formatCurrency(Number(value ?? 0));
  return {
    customerName: input.customerName,
    customerEmail: input.customerEmail,
    summary: [
      { label: 'Available balance', value: money(b?.availableBalance) },
      { label: 'Reserved amount', value: money(b?.reservedAmount) },
      { label: 'Total paid', value: money(b?.totalPaid) },
      { label: 'Total due', value: money(b?.totalDue) },
      { label: 'Monthly due', value: money(b?.monthlyDue) },
      { label: 'Next payment date', value: day(b?.nextPaymentDate ?? null) },
    ],
    schedules: input.schedules.map((s) => ({
      property: s.propertyName || 'Property',
      monthly: money(s.monthlyAmortization),
      term: `${s.termMonths} months`,
      totalPayable: money(s.totalAmountPayable),
    })),
    // Oldest first, the order a statement is read in.
    transactions: [...input.transactions]
      .filter((t) => t.status === 'completed')
      .sort((l, r) => (l.recordedDate || '').localeCompare(r.recordedDate || ''))
      .map((t) => ({
        date: day(t.recordedDate || t.processedAt || t.createdAt),
        description: t.description || '—',
        property: t.propertyName || '—',
        type: TYPE_LABEL[t.type] ?? t.type,
        amount: money(t.type === 'refund' ? -Math.abs(t.amount) : t.amount),
        reference: t.referenceNumber || '—',
      })),
  };
}

/** One line per customer, for the first page of the all-customers export. */
export function statementOverview(statements: readonly Statement[]) {
  const pick = (statement: Statement, label: string) => statement.summary.find((row) => row.label === label)?.value ?? '—';
  return statements.map((statement) => ({
    customerName: statement.customerName,
    totalPaid: pick(statement, 'Total paid'),
    totalDue: pick(statement, 'Total due'),
    availableBalance: pick(statement, 'Available balance'),
  }));
}

/** The watermark line: who exported it and when, in Philippine time. */
export function exportStamp(exportedBy: string, at: Date): string {
  const when = new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Manila',
  }).format(at);
  return `Exported by ${exportedBy.trim() || 'a PHILVIEW user'} on ${when} (PHT)`;
}
