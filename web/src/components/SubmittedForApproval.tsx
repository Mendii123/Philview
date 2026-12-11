'use client';

import { Button } from './ui/button';
import { DomainStatus } from './DomainStatus';
import type { PendingApproval } from '@/types/pendingApproval';
import { activityStatusLabel } from '@/lib/submissionStatus';
import { useGuardedWrite } from '@/lib/useGuardedWrite';

/**
 * The accountant's own records that are not in the list below: a save whose second step (carrying
 * it out, `carryOutOwnSubmission`) did not finish, or an older rejected request with its reason.
 * Nothing waits for approval since 2026-10-21, so a pending row means "try again", and says so.
 * Renders nothing when there are none.
 */
export function SubmittedForApproval({
  submissions,
  formatDate,
  onFinish,
}: {
  submissions: PendingApproval[];
  formatDate: (value: string) => string;
  /** Carries out one pending record again; resolves once it has been tried. */
  onFinish: (id: string) => Promise<void>;
}) {
  const { guard, isPending, isBusy } = useGuardedWrite();
  if (submissions.length === 0) return null;
  return (
    <section aria-label="Not saved yet" className="space-y-3">
      <div>
        <p className="text-sm font-semibold">Not saved yet</p>
        <p className="text-xs text-muted-foreground">
          These did not finish saving. Finish them to add them to the list below.
        </p>
      </div>
      {submissions.map((submission) => (
        <div key={submission.id} className="rounded-surface border border-dashed p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{submission.summary}</p>
                <DomainStatus
                  domain="approval"
                  status={submission.status}
                  label={activityStatusLabel(submission.status)}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Submitted <span className="figure">{formatDate(submission.submittedAt)}</span>
                {typeof submission.data?.propertyName === 'string' && submission.data.propertyName
                  ? ` / ${submission.data.propertyName}`
                  : ''}
              </p>
              {submission.status === 'rejected' ? (
                <p className="text-sm text-muted-foreground">
                  Rejected by {submission.reviewedByName ?? 'an approver'}
                  {submission.rejectionReason ? `: ${submission.rejectionReason}` : '.'}
                </p>
              ) : null}
            </div>
            {submission.status === 'pending' ? (
              <Button
                size="sm"
                disabled={isBusy}
                onClick={() =>
                  void guard(submission.id, {
                    write: () => onFinish(submission.id),
                    errorMessage: 'Could not finish saving. Please try again.',
                  })
                }
              >
                {isPending(submission.id) ? 'Saving…' : 'Finish saving'}
              </Button>
            ) : null}
          </div>
        </div>
      ))}
    </section>
  );
}
