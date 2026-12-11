'use client';

import { toast } from 'sonner';
import { auth } from '@/lib/firebaseClient';
import { currentTeam, TEAM_LABELS, TEAMS, type Team } from '@/lib/reassign';
import { useGuardedWrite } from '@/lib/useGuardedWrite';
import { Button } from './ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu';

/** QG-7: pass an inquiry or appointment to the team it should have gone to. */
export function TransferMenu({
  kind,
  record,
  onMoved,
}: {
  kind: 'inquiry' | 'appointment';
  record: { id: string; department?: string; type?: string };
  /** For a list that is fetched once rather than listened to. */
  onMoved?: () => void;
}) {
  const { isBusy, guard } = useGuardedWrite();
  const from = currentTeam(record);

  const transfer = (team: Team) =>
    guard(`transfer-${record.id}`, {
      errorMessage: 'Could not transfer it. Please try again.',
      write: async () => {
        const idToken = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/reassign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ kind, id: record.id, team }),
        });
        if (!res.ok) throw new Error(`reassign answered ${res.status}`);
        toast.success(`Transferred to ${TEAM_LABELS[team]}.`);
        onMoved?.();
      },
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" disabled={isBusy}>
          Transfer
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {TEAMS.filter((team) => team !== from).map((team) => (
          <DropdownMenuItem key={team} onSelect={() => void transfer(team)}>
            To {TEAM_LABELS[team]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
