'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useGuardedWrite } from '@/lib/useGuardedWrite';
import {
  PURCHASE_NOTE_MAX_LENGTH,
  PURCHASE_STEPS,
  PURCHASE_STEP_STATUSES,
  PURCHASE_STEP_STATUS_LABELS,
  type PurchaseStepKey,
  type PurchaseStepState,
  type PurchaseStepStatus,
  applyPurchaseStepEdits,
} from '@/lib/purchaseProgress';
import { fetchPurchaseProgress, savePurchaseProgress } from '@/lib/purchaseProgressStore';

type Edits = Record<PurchaseStepKey, { status: PurchaseStepStatus; note: string }>;

interface PurchaseProgressDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  customerName: string;
  propertyId: string;
  propertyName: string;
  staff: { id: string; name: string };
}

/**
 * QA #22: the accountant updates one purchase's steps. The customer sees them on My Properties
 * (web and app) and is notified when a step becomes "Done". Not an SOD maker-checker item: a step
 * records something that already happened at the office, it moves no money.
 */
export function PurchaseProgressDialog({
  open,
  onOpenChange,
  customerId,
  customerName,
  propertyId,
  propertyName,
  staff,
}: PurchaseProgressDialogProps) {
  const { isPending, guard } = useGuardedWrite();
  const [before, setBefore] = React.useState<Record<PurchaseStepKey, PurchaseStepState> | null>(null);
  const [edits, setEdits] = React.useState<Edits | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchPurchaseProgress(customerId, propertyId)
      .then((progress) => {
        if (cancelled) return;
        setBefore(progress.steps);
        setEdits(
          Object.fromEntries(
            PURCHASE_STEPS.map((s) => [s.key, { status: progress.steps[s.key].status, note: progress.steps[s.key].note ?? '' }])
          ) as Edits
        );
        setLoadError(null);
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load this purchase’s progress. Close and try again.');
      });
    return () => {
      cancelled = true;
      setBefore(null);
      setEdits(null);
    };
  }, [open, customerId, propertyId]);

  const save = () => {
    if (!before || !edits) return;
    const steps = applyPurchaseStepEdits(before, edits, new Date().toISOString());
    return guard('purchase-progress', {
      write: async () => {
        await savePurchaseProgress({
          customerId,
          propertyId,
          propertyName,
          before,
          steps,
          updatedBy: staff.id,
          updatedByName: staff.name,
          nowIso: new Date().toISOString(),
        });
        toast.success(`Progress saved for ${customerName}.`);
        onOpenChange(false);
      },
      errorMessage: 'Could not save the progress. Please try again.',
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Purchase progress</DialogTitle>
          <DialogDescription>
            {customerName} · {propertyName}. The customer sees these steps on My Properties and is notified when a step is marked Done.
          </DialogDescription>
        </DialogHeader>

        {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}
        {!edits && !loadError ? <p className="text-sm text-muted-foreground">Loading…</p> : null}

        {edits ? (
          <ol className="divide-y">
            {PURCHASE_STEPS.map((step, index) => (
              <li key={step.key} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    <span className="figure mr-2 text-muted-foreground">{index + 1}</span>
                    {step.label}
                  </p>
                  <label htmlFor={`progress-note-${step.key}`} className="sr-only">
                    Note for {step.label}
                  </label>
                  <Input
                    id={`progress-note-${step.key}`}
                    value={edits[step.key].note}
                    maxLength={PURCHASE_NOTE_MAX_LENGTH}
                    placeholder="Optional note the customer will see"
                    className="mt-2"
                    onChange={(e) => setEdits((prev) => (prev ? { ...prev, [step.key]: { ...prev[step.key], note: e.target.value } } : prev))}
                  />
                </div>
                <Select
                  value={edits[step.key].status}
                  onValueChange={(value) =>
                    setEdits((prev) => (prev ? { ...prev, [step.key]: { ...prev[step.key], status: value as PurchaseStepStatus } } : prev))
                  }
                >
                  <SelectTrigger aria-label={`Status of ${step.label}`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PURCHASE_STEP_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>
                        {PURCHASE_STEP_STATUS_LABELS[status]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            ))}
          </ol>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!edits || isPending('purchase-progress')} onClick={() => void save()}>
            Save progress
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
