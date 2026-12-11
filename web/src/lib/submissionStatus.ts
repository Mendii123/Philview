import type { PendingApproval, PendingApprovalType } from "@/types/pendingApproval";

/**
 * How an activity record's status reads now that nothing waits for approval (2026-10-21): approved
 * means it took effect; pending means the save did not finish; rejected is an older decision.
 */
export function activityStatusLabel(status: string): string {
  if (status === 'approved') return 'Recorded';
  if (status === 'pending') return 'Not saved yet';
  if (status === 'rejected') return 'Rejected';
  return status;
}

/** How long a rejected submission stays visible to its submitter, so the reason is seen. */
export const REJECTED_VISIBLE_DAYS = 7;

/**
 * The submitter's own requests of one type that belong above the ledger or schedule list (QA
 * 2026-10-20): every one still `pending`, plus any rejected in the last [REJECTED_VISIBLE_DAYS] days.
 * Approved ones are left out because they now appear in the real list. Newest first.
 */
export function visibleSubmissions(
  approvals: PendingApproval[],
  type: PendingApprovalType,
  nowMs: number
): PendingApproval[] {
  const cutoff = nowMs - REJECTED_VISIBLE_DAYS * 24 * 60 * 60 * 1000;
  return approvals
    .filter((approval) => approval.type === type)
    .filter((approval) => {
      if (approval.status === "pending") return true;
      if (approval.status !== "rejected") return false;
      const reviewed = Date.parse(approval.reviewedAt ?? approval.submittedAt);
      return Number.isFinite(reviewed) && reviewed >= cutoff;
    })
    .sort((left, right) => (Date.parse(right.submittedAt) || 0) - (Date.parse(left.submittedAt) || 0));
}
