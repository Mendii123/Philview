import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebaseClient";
import { newestFirst } from "./newestFirst";

/**
 * A bookable venue for the Marketing Coordinator calendar (backlog §6.5).
 *
 * Coordinator-managed rather than seeded from a fixed list (Bench's call, 2026-09-04) — there is no
 * canonical Philstar venue list to hardcode. `active` is a soft-delete: past `marketingEvents` keep
 * a valid `venueId` to join against even after a venue is retired, rather than dangling.
 */
export interface Venue {
  id: string;
  name: string;
  capacity?: number;
  notes?: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

const COLLECTION = "venues";

const stripUndefined = (payload: Record<string, unknown>): Record<string, unknown> => {
  Object.keys(payload).forEach((key) => {
    if (payload[key] === undefined) delete payload[key];
  });
  return payload;
};

const mapDoc = (d: { id: string; data: (options?: { serverTimestamps?: 'estimate' }) => Record<string, unknown> }): Venue => {
  const data = d.data({ serverTimestamps: 'estimate' });
  return {
    id: d.id,
    name: (data.name as string) ?? "",
    capacity: typeof data.capacity === "number" ? (data.capacity as number) : undefined,
    notes: (data.notes as string) || undefined,
    active: data.active !== false,
    createdAt: (data.createdAt as string) || undefined,
    updatedAt: (data.updatedAt as string) || undefined,
  };
};

export function subscribeToVenues(
  onUpdate: (venues: Venue[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTION),
    (snapshot) => onUpdate(newestFirst(snapshot.docs.map(mapDoc))),
    (error) => onError?.(error)
  );
}

export async function createVenue(input: {
  name: string;
  capacity?: number;
  notes?: string;
}): Promise<string> {
  const now = new Date().toISOString();
  const payload = stripUndefined({ ...input, active: true, createdAt: now, updatedAt: now });
  const ref = await addDoc(collection(db, COLLECTION), payload);
  return ref.id;
}

export async function updateVenue(
  venueId: string,
  updates: Partial<Pick<Venue, "name" | "capacity" | "notes">>
): Promise<void> {
  const payload = stripUndefined({ ...updates, updatedAt: new Date().toISOString() });
  await updateDoc(doc(db, COLLECTION, venueId), payload);
}

/** Soft-delete — see the `active` field doc above. */
export async function archiveVenue(venueId: string): Promise<void> {
  await updateDoc(doc(db, COLLECTION, venueId), {
    active: false,
    updatedAt: new Date().toISOString(),
  });
}
