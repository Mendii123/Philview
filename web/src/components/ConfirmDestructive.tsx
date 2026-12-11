'use client';

import * as React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from './ui/alert-dialog';
import { buttonVariants } from './ui/button';

/**
 * A confirmation gate for an irreversible `deleteDoc` (Q70).
 *
 * **The asymmetry this closes is the argument for it:** *creating* a property is an SOD
 * maker-checker item needing an owner or director to approve it, while *deleting* one was a single
 * unguarded click on a ghost button sitting beside Edit in a dense row. Deleting a furniture model
 * removes it from every customer's AR session on Android.
 *
 * The repo already had this pattern and already used it for the **less** dangerous action --
 * permanent staff deletion on both privileged dashboards, which can only reach an already-archived
 * account. This lifts that same shape out of `DirectorDashboard`/`CompanyOwnerDashboard` so the four
 * hard deletes share one wording convention instead of four hand-rolled dialogs.
 *
 * `confirmLabel` repeats the verb rather than saying "OK", so the destructive button says what it
 * does when it is the last thing read before the click.
 */
export interface ConfirmDestructiveProps {
  /** Rendered as the trigger. Must accept a ref and the usual button props. */
  trigger: React.ReactNode;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  /** The way out. Say something else when the confirm verb is itself "Cancel ...". */
  cancelLabel?: string;
  onConfirm: () => void;
}

export function ConfirmDestructive({
  trigger,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
}: ConfirmDestructiveProps) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: 'destructive' })}
            onClick={onConfirm}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
