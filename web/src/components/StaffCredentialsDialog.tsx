'use client';
import { toast } from 'sonner';
import { Button } from './ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { formatStaffCredentials, type StaffCredentials } from '@/lib/staffAccounts';
import { type CredentialsMail, describeCredentialsDelivery } from '@/lib/staffWelcomeEmail';

/**
 * The one time a new staff account's temporary password is shown (Owner's New Director form, and the
 * Director's New Staff form since 2026-10-18). QA #4 review: an AlertDialog, and Escape is swallowed:
 * it closes only on the button, because closing it is the last time this password can be read.
 */
export function StaffCredentialsDialog({
  credentials,
  credentialsMail,
  onClose,
}: {
  credentials: StaffCredentials | null;
  credentialsMail: CredentialsMail | null;
  onClose: () => void;
}) {
  const copy = async () => {
    if (!credentials) return;
    try {
      await navigator.clipboard.writeText(formatStaffCredentials(credentials));
      toast.success('Sign-in details copied.');
    } catch {
      toast.error('Could not copy. Select the details and copy them by hand.');
    }
  };

  return (
    <AlertDialog open={credentials !== null}>
      <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>Staff account created</AlertDialogTitle>
          <AlertDialogDescription>{describeCredentialsDelivery(credentialsMail)}</AlertDialogDescription>
        </AlertDialogHeader>
        {credentials ? (
          <dl className="grid gap-3 border border-border bg-card p-4">
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Email</dt>
              <dd className="figure mt-1 break-all text-sm text-foreground">{credentials.email}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Temporary password</dt>
              <dd className="figure mt-1 select-all break-all text-sm text-foreground">
                {credentials.temporaryPassword}
              </dd>
            </div>
          </dl>
        ) : null}
        <p className="text-sm text-muted-foreground">
          They can change the password under Profile after they sign in.
        </p>
        <AlertDialogFooter>
          <Button type="button" variant="outline" onClick={() => void copy()}>
            Copy sign-in details
          </Button>
          <AlertDialogAction onClick={onClose}>I have saved these</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
