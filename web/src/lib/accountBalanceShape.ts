/**
 * The pure half of `financial.ts`: the shape of a customer's `accountBalances/{uid}` aggregate and the
 * two functions the Balance page uses to read it (`mapAccountBalanceDoc`, `buildDefaultBalance`).
 *
 * Split out (Philip Grounded Core Plan, Phase 1) so Philip's server-side facts read a balance through
 * EXACTLY the mapper the Balance page uses, without booting the client Firebase SDK on the server.
 * Before this, Philip read legacy balance fields on `users/{uid}` through MCP, so he could state a
 * balance the Balance page does not show. `financial.ts` re-exports everything here.
 */

export type LegacyFinancialTransaction = {
  label: string;
  amount: number;
  date: string;
  type: "credit" | "debit";
};

export type AccountBalanceRecord = {
  customerId: string;
  availableBalance: number;
  reservedAmount: number;
  totalPaid: number;
  totalDue: number;
  monthlyDue: number;
  nextPaymentDate?: Date | null;
  paymentScheduleId?: string | null;
  lastUpdated?: Date;
};

const roundCurrency = (value: number) => Math.round(value * 100) / 100;

const coerceDate = (value: unknown): Date | undefined => {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  if (typeof value === "object") {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === "function") {
      return candidate.toDate();
    }
    if (typeof candidate.seconds === "number") {
      return new Date(candidate.seconds * 1000);
    }
  }
  return undefined;
};

/** The balance a customer has before any `accountBalances` doc exists, from legacy `users/{uid}` fields. */
export const buildDefaultBalance = (
  customerId: string,
  userData?: Record<string, unknown>
): AccountBalanceRecord => {
  const legacyTransactions = Array.isArray(userData?.transactions)
    ? (userData?.transactions as LegacyFinancialTransaction[])
    : [];
  const credits =
    typeof userData?.credits === "number"
      ? userData.credits
      : legacyTransactions.filter((item) => item.amount > 0).reduce((sum, item) => sum + item.amount, 0);
  const debits =
    typeof userData?.debits === "number"
      ? userData.debits
      : legacyTransactions.filter((item) => item.amount < 0).reduce((sum, item) => sum + item.amount, 0);
  const balance =
    typeof userData?.available === "number"
      ? userData.available
      : typeof userData?.balance === "number"
        ? userData.balance + credits + debits
        : credits + debits;

  return {
    customerId,
    availableBalance: roundCurrency(balance),
    reservedAmount: 0,
    totalPaid: roundCurrency(Math.max(0, credits + debits)),
    totalDue: 0,
    monthlyDue: 0,
    nextPaymentDate: null,
    paymentScheduleId: null,
  };
};

export const mapAccountBalanceDoc = (snapshot: {
  id: string;
  data: (options?: { serverTimestamps?: 'estimate' }) => Record<string, unknown> | undefined;
}): AccountBalanceRecord => {
  const data = snapshot.data({ serverTimestamps: 'estimate' });
  if (!data) {
    return buildDefaultBalance(snapshot.id);
  }
  return {
    customerId: snapshot.id,
    availableBalance: Number(data.availableBalance ?? 0),
    reservedAmount: Number(data.reservedAmount ?? 0),
    totalPaid: Number(data.totalPaid ?? 0),
    totalDue: Number(data.totalDue ?? 0),
    monthlyDue: Number(data.monthlyDue ?? 0),
    nextPaymentDate: coerceDate(data.nextPaymentDate) ?? null,
    paymentScheduleId: typeof data.paymentScheduleId === "string" ? data.paymentScheduleId : null,
    lastUpdated: coerceDate(data.lastUpdated),
  };
};
