'use client';

import * as React from 'react';
import { DomainStatus } from './DomainStatus';
import { formatDate } from '@/lib/dateFormat';
import {
  PURCHASE_STEPS,
  PURCHASE_STEP_STATUS_LABELS,
  type PurchaseProgress,
  summarizePurchaseProgress,
} from '@/lib/purchaseProgress';

/**
 * QA #22: the customer's read-only view of one purchase's steps, from reservation to title. Drawn as
 * a numbered list (the survey-drawing schedule), each step with the same square status mark used
 * across the app. A step that does not apply to this purchase is shown as "Not needed", not hidden,
 * so the customer can see the whole path.
 */
export function PurchaseProgressSteps({ progress }: { progress: PurchaseProgress }) {
  const summary = summarizePurchaseProgress(progress.steps);
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">
        <span className="figure text-foreground">
          {summary.done} of {summary.applicable}
        </span>{' '}
        steps done{summary.current ? ` · Next: ${summary.current.label}` : ' · All steps complete'}
      </p>
      <ol className="divide-y">
        {PURCHASE_STEPS.map((step, index) => {
          const state = progress.steps[step.key];
          return (
            <li key={step.key} className="flex items-start justify-between gap-4 py-2">
              <div className="flex min-w-0 items-start gap-3">
                <span className="figure w-5 shrink-0 text-right text-xs text-muted-foreground">{index + 1}</span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{step.label}</p>
                  <p className="text-xs text-muted-foreground">{step.detail}</p>
                  {state.note ? <p className="mt-1 break-words text-xs text-foreground">{state.note}</p> : null}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <DomainStatus domain="progress" status={state.status} label={PURCHASE_STEP_STATUS_LABELS[state.status]} />
                {state.status === 'done' && state.updatedAt ? (
                  <span className="figure text-xs text-muted-foreground">{formatDate(state.updatedAt)}</span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
