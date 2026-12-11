import { newestFirst } from './newestFirst';

/**
 * One customer's records, picked out of what a dashboard already streams (mock defense 2026-10-21,
 * M3: the Director sees each customer and everything that happens to them, live and VIEW ONLY --
 * the accountant stays the one who changes customer records). No query of its own, so it is as live
 * as the listeners it reads from.
 */
export function customerOverview<
  A extends { userId?: string },
  I extends { userId?: string },
  T extends { customerId: string },
  B extends { customerId: string },
  D extends { customerId: string },
  Q extends { customerId: string },
>(
  customerId: string,
  sources: { appointments: readonly A[]; inquiries: readonly I[]; transactions: readonly T[]; balances: readonly B[]; documents: readonly D[]; quotations: readonly Q[] },
) {
  return {
    balance: sources.balances.find((b) => b.customerId === customerId) ?? null,
    appointments: newestFirst(sources.appointments.filter((a) => a.userId === customerId)),
    inquiries: newestFirst(sources.inquiries.filter((i) => i.userId === customerId)),
    transactions: newestFirst(sources.transactions.filter((t) => t.customerId === customerId)),
    documents: newestFirst(sources.documents.filter((d) => d.customerId === customerId)),
    quotations: newestFirst(sources.quotations.filter((q) => q.customerId === customerId)),
  };
}
