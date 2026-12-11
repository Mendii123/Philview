'use client';

import React from 'react';
import { toast } from 'sonner';
import { Mail } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { ACCOUNT_TEXT_MAX_LENGTH } from '@/lib/accountFieldLimits';
import { describeMailForward, validateForwardTo } from '@/lib/staffMailForward';
import { provisionStaffMail, resendStaffMailConfirmation, type StaffMailStatus } from '@/lib/staffMailClient';
import { useGuardedWrite } from '@/lib/useGuardedWrite';

interface StaffMailForwardLineProps {
  uid: string;
  status: StaffMailStatus | undefined;
  /** False for a read-only viewer; the line still shows the state. */
  canManage: boolean;
  onChanged: () => void;
}

/**
 * One account row's work-mail line: where its @philview.org address forwards, and the action that
 * state needs (set it up, send the confirmation again, or point it at another inbox). Renders
 * nothing for accounts the server did not report, i.e. older addresses outside our domain.
 */
export function StaffMailForwardLine({ uid, status, canManage, onChanged }: StaffMailForwardLineProps) {
  const { isPending, guard } = useGuardedWrite();
  const [editing, setEditing] = React.useState(false);
  const [forwardTo, setForwardTo] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const inputId = `mail-forward-${uid}`;

  if (!status) return null;

  const save = async () => {
    const checked = validateForwardTo(forwardTo);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setError(null);
    await guard(`mail-${uid}`, {
      write: async () => {
        const result = await provisionStaffMail(uid, checked.email);
        setEditing(false);
        setForwardTo('');
        toast.success(
          result.status.state === 'active'
            ? 'Work mail now forwards to that inbox.'
            : 'Forwarding set up. Cloudflare emailed that inbox a link — it starts once they click it.'
        );
        onChanged();
      },
      errorMessage: (e) => (e instanceof Error ? e.message : 'Could not set up forwarding. Please try again.'),
    });
  };

  const resend = () =>
    guard(`mail-${uid}`, {
      write: async () => {
        const { result } = await resendStaffMailConfirmation(uid);
        toast.success(result === 'already-confirmed' ? 'That inbox is already confirmed.' : 'Confirmation email sent again.');
        onChanged();
      },
      errorMessage: (e) => (e instanceof Error ? e.message : 'Could not resend the confirmation. Please try again.'),
    });

  const busy = isPending(`mail-${uid}`);
  const canSetUp = canManage && (status.state === 'not-set-up' || status.state === 'active' || status.state === 'awaiting-confirmation');

  return (
    <div className="mt-1 space-y-2">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{describeMailForward(status.state, status.forwardTo)}</span>
        {canManage && status.state === 'awaiting-confirmation' ? (
          <Button type="button" size="sm" variant="link" className="h-auto p-0 text-xs" disabled={busy} onClick={() => void resend()}>
            Resend confirmation
          </Button>
        ) : null}
        {canSetUp && !editing ? (
          <Button type="button" size="sm" variant="link" className="h-auto p-0 text-xs" disabled={busy} onClick={() => setEditing(true)}>
            {status.state === 'not-set-up' ? 'Set up forwarding' : 'Change inbox'}
          </Button>
        ) : null}
      </p>
      {editing ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor={inputId} className="sr-only">
            Personal email to forward work mail to
          </label>
          <Input
            id={inputId}
            type="email"
            inputMode="email"
            autoComplete="off"
            maxLength={ACCOUNT_TEXT_MAX_LENGTH}
            value={forwardTo}
            onChange={(e) => setForwardTo(e.target.value)}
            placeholder="their.name@gmail.com"
            className="sm:max-w-xs"
          />
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
              Save
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setEditing(false); setError(null); }}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
