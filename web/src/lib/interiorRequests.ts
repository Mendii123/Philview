import { collection, onSnapshot, query, where, type DocumentData } from 'firebase/firestore';
import { db } from '@/lib/firebaseClient';
import type { InteriorRequestStatus } from '@/lib/interiors';

/**
 * A customer's own interior requests, for the web "My Interior Requests" page (2026-10-03). One
 * document per property (`interiors/{userId}_{propertyId}`, written by Android's
 * `submitInteriorForReview`), with every floor's furniture summarised in `details`, one line per
 * floor. Rules let the customer read only their own (`resource.data.userId == uid`).
 */
export type InteriorRequestRecord = {
  id: string;
  propertyId: string;
  propertyName: string;
  status: InteriorRequestStatus;
  floorLines: string[];
  staffNote?: string;
  respondedByName?: string;
  updatedAt?: Date;
};

const STATUSES: readonly InteriorRequestStatus[] = ['Pending', 'Approved', 'Rejected'];

/** The stored `propertyId`, else the part of the doc id after `{userId}_`. */
export function propertyIdFromInteriorDocId(docId: string, userId: string, stored?: unknown): string {
  if (typeof stored === 'string' && stored) return stored;
  const prefix = `${userId}_`;
  return docId.startsWith(prefix) ? docId.slice(prefix.length) : '';
}

const toDate = (value: unknown): Date | undefined => {
  const candidate = value as { toDate?: () => Date } | null | undefined;
  return typeof candidate?.toDate === 'function' ? candidate.toDate() : value instanceof Date ? value : undefined;
};

export function mapInteriorRequestDoc(
  snapshot: { id: string; data: (options?: { serverTimestamps?: 'estimate' }) => DocumentData },
  userId: string
): InteriorRequestRecord {
  const data = snapshot.data({ serverTimestamps: 'estimate' });
  // An unknown status is Pending, never Approved: a typo must not read as a decision.
  const status = STATUSES.find((s) => s === data.status) ?? 'Pending';
  const details = typeof data.details === 'string' ? data.details : '';
  return {
    id: snapshot.id,
    propertyId: propertyIdFromInteriorDocId(snapshot.id, userId, data.propertyId),
    propertyName: typeof data.propertyName === 'string' && data.propertyName ? data.propertyName : 'Property',
    status,
    floorLines: details.split('\n').map((line) => line.trim()).filter(Boolean),
    staffNote: typeof data.staffNote === 'string' && data.staffNote ? data.staffNote : undefined,
    respondedByName: typeof data.respondedByName === 'string' ? data.respondedByName : undefined,
    updatedAt: toDate(data.updatedAt),
  };
}

/** Live list of the customer's own requests, newest first. Returns the unsubscribe. */
export function subscribeToOwnInteriorRequests(
  userId: string,
  onUpdate: (records: InteriorRequestRecord[]) => void,
  onError: (error: Error) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'interiors'), where('userId', '==', userId)),
    (snap) =>
      onUpdate(
        snap.docs
          .map((d) => mapInteriorRequestDoc(d, userId))
          .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0))
      ),
    onError
  );
}
