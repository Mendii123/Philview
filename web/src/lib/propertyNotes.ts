import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebaseClient";

/**
 * One staff member's private note on a property, in
 * `users/{staffUid}/propertyNotes/{propertyId}`.
 *
 * Mirrors `wishlist.ts`'s shape on purpose (doc id = property id, so re-saving overwrites
 * rather than duplicates; an ISO string, never `serverTimestamp()`, for the same
 * cross-platform-shape reason wishlist and fcmTokens already use). Unlike wishlist this
 * collection has no Android counterpart today — it's a web-only, staff-only feature — but
 * following the same shape means there is nothing new to learn if that ever changes.
 *
 * Deliberately a single free-text field edited by one person, not multi-viewer shared
 * state, so this is a one-shot read/write rather than a live `onSnapshot` — there is no one
 * else's edit to react to.
 */
export interface PropertyNote {
  propertyId: string;
  note: string;
  updatedAt: string;
}

/** Reads the signed-in staff member's note for a property, or `null` if none exists yet. */
export async function getPropertyNote(
  staffUserId: string,
  propertyId: string
): Promise<PropertyNote | null> {
  const snap = await getDoc(doc(db, "users", staffUserId, "propertyNotes", propertyId));
  if (!snap.exists()) return null;
  const data = snap.data({ serverTimestamps: 'estimate' });
  return {
    propertyId,
    note: typeof data.note === "string" ? data.note : "",
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
  };
}

/**
 * Saves a staff member's note for a property, overwriting whatever was there.
 * Saving an empty string is a deliberate "clear the note", not a no-op.
 */
export async function savePropertyNote(
  staffUserId: string,
  propertyId: string,
  note: string
): Promise<void> {
  await setDoc(doc(db, "users", staffUserId, "propertyNotes", propertyId), {
    propertyId,
    note,
    updatedAt: new Date().toISOString(),
  });
}
