/**
 * A schedule is overdue when an unpaid payment's due date has passed (team QA 2026-11-01, QG-13).
 * Read from the DATE, never from the stored `overdue` status: that is written only when the
 * accountant's Recalculate or a recorded payment runs reconciliation, so a schedule nobody touched
 * stays `pending` past its due date, and the Owner's tile, which read the status, showed 0.
 */
export function isScheduleOverdue(
  schedule: { payments: ReadonlyArray<{ status: string; dueDate: Date | string }> },
  nowMs: number = Date.now(),
): boolean {
  return schedule.payments.some((payment) => {
    const due = payment.dueDate instanceof Date ? payment.dueDate.getTime() : new Date(payment.dueDate).getTime();
    return payment.status !== 'paid' && due < nowMs;
  });
}
