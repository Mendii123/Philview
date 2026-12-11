'use client';

import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebaseClient';
import { DomainStatus } from './DomainStatus';
import { formatDateTime } from '@/lib/dateFormat';

/**
 * Web Testing Backlog S4.4 -- the same gap as S4.1, one collection over:
 * respondToDocumentRequest() has written an append-only history to
 * documentRequests/{id}/staffNotes since 2026-09-04, but nothing displayed it.
 */

type NoteEntry = {
  id: string;
  note: string;
  status: string;
  respondedByName?: string;
  createdAt?: { toDate: () => Date };
};

export function DocumentRequestNoteHistory({ requestId }: { requestId: string }) {
  const [entries, setEntries] = useState<NoteEntry[]>([]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'documentRequests', requestId, 'staffNotes'), (snap) => {
      const next = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) } as NoteEntry));
      next.sort((a, b) => (a.createdAt?.toDate().getTime() ?? 0) - (b.createdAt?.toDate().getTime() ?? 0));
      setEntries(next);
    });
    return () => unsub();
  }, [requestId]);

  if (entries.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Note History</p>
      <div className="space-y-2 max-h-48 overflow-y-auto rounded-md border p-3">
        {entries.map((entry) => (
          <div key={entry.id} className="text-sm">
            <div className="flex items-center gap-2">
              <DomainStatus domain="request" status={entry.status} />
              <span className="text-xs text-muted-foreground">
                {entry.respondedByName ? `${entry.respondedByName} — ` : ''}
                {entry.createdAt ? <span className="figure">{formatDateTime(entry.createdAt)}</span> : ''}
              </span>
            </div>
            {entry.note ? <p className="text-muted-foreground">{entry.note}</p> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
