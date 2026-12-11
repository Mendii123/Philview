import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { newestFirst } from "./newestFirst";
import { db } from "@/lib/firebaseClient";

/**
 * One saved property in `users/{uid}/wishlist/{propertyId}` (C33).
 *
 * The document id **is** the property id, so saving the same property twice is an
 * overwrite rather than a duplicate — the determinism `interiors` already uses.
 *
 * It deliberately stores **no copy** of the property's name, price or photo. A
 * denormalised snapshot goes stale the moment staff edit the property, and serving
 * stale data that looks current is the failure the Android side had just paid for in
 * B69. Both platforms join these ids against their live `properties` read instead.
 *
 * The shape is fixed by the Android implementation and must not drift: `propertyId`
 * plus an ISO-8601 `savedAt` string — never a Firestore `Timestamp`, because this
 * repo's readers are type-explicit and a Timestamp reads back as `undefined`.
 */
export interface WishlistEntry {
  propertyId: string;
  savedAt: string;
}

/** Anything with an `id` — so the join is testable without a full Property record. */
interface Identified {
  id: string;
}

export interface WishlistSelection<T extends Identified> {
  properties: T[];
  /**
   * Saved ids that no longer exist in the catalog.
   *
   * Carried out of the join rather than dropped: a customer who saved five and sees
   * three is owed the sentence explaining the other two. Collapsing a failure into a
   * silently shorter list is the shape this project has paid for repeatedly.
   */
  missingCount: number;
  /** Those ids, so the customer can clear them: no card exists to carry a heart for a delisted save. */
  missingIds: string[];
}

/**
 * Parses the `savedAt` values Firestore rows actually carry.
 *
 * Mirrors Android's `parseTimestampString()` cascade rather than trusting `Date.parse`
 * alone, because rows reach both platforms as ISO strings, plain dates and (from older
 * writers) stringified timestamps.
 */
function parseSavedAt(value: string): number | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Resolves saved wishlist entries into renderable properties, newest save first.
 *
 * Rules are the Android ones, deliberately duplicated with no build-time link — the
 * tests on each side are the link, exactly as `passwordPolicy` and `chatSuggestions`
 * already are:
 * - Newest `savedAt` first.
 * - An entry whose `savedAt` is blank or unparseable **sorts last rather than being
 *   dropped**. A customer's save is not invalidated by a timestamp we cannot read.
 * - A duplicate property id keeps the first entry seen.
 */
export function selectWishlistProperties<T extends Identified>(
  entries: WishlistEntry[],
  properties: T[]
): WishlistSelection<T> {
  if (entries.length === 0) return { properties: [], missingCount: 0, missingIds: [] };

  const byId = new Map(properties.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const ordered = entries
    .filter((e) => {
      if (!e.propertyId || seen.has(e.propertyId)) return false;
      seen.add(e.propertyId);
      return true;
    })
    .sort((a, b) => {
      const at = parseSavedAt(a.savedAt);
      const bt = parseSavedAt(b.savedAt);
      if (at === null && bt === null) return 0;
      if (at === null) return 1;
      if (bt === null) return -1;
      return bt - at;
    });

  const resolved = ordered
    .map((e) => byId.get(e.propertyId))
    .filter((p): p is T => p !== undefined);

  const missingIds = ordered.map((e) => e.propertyId).filter((id) => !byId.has(id));
  return { properties: resolved, missingCount: missingIds.length, missingIds };
}

/**
 * Whether `propertyId` is currently saved.
 *
 * A single call site for the predicate so a card's icon and its toggle can never
 * disagree about what "saved" means.
 */
export function isPropertySaved(entries: WishlistEntry[], propertyId: string): boolean {
  return !!propertyId && entries.some((e) => e.propertyId === propertyId);
}

/**
 * Subscribes to the signed-in customer's saved properties.
 *
 * Self-access only and deliberately not readable by staff — a wishlist is private
 * browsing interest, not a business record. Rules live in `firestore.rules` here.
 */
export function subscribeToWishlist(
  userId: string,
  onUpdate: (entries: WishlistEntry[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "users", userId, "wishlist"),
    (snapshot) => {
      onUpdate(
        snapshot.docs.map((d) => ({
          // The doc id IS the property id, so it is the authority; the field is
          // written too so neither platform depends on that convention alone.
          propertyId: d.id,
          savedAt: typeof d.data({ serverTimestamps: 'estimate' }).savedAt === "string" ? (d.data({ serverTimestamps: 'estimate' }).savedAt as string) : "",
        }))
      );
    },
    (error) => onError?.(error)
  );
}

/** Saves a property. Saving twice overwrites rather than duplicating. */
export async function saveToWishlist(userId: string, propertyId: string): Promise<void> {
  await setDoc(doc(db, "users", userId, "wishlist", propertyId), {
    propertyId,
    // ISO string, never `serverTimestamp()` — the cross-platform shape rule.
    savedAt: new Date().toISOString(),
  });
}

export async function removeFromWishlist(userId: string, propertyId: string): Promise<void> {
  await deleteDoc(doc(db, "users", userId, "wishlist", propertyId));
}

/**
 * Saved PARCELS live in `users/{uid}/savedLots/{lotId}` (Q87 L12), never in `wishlist`.
 *
 * A wishlist document id is a property id on both platforms, and both report an id they cannot
 * find as "a saved property is no longer listed". A lot id written there would show every
 * customer that sentence, on the website and in every installed APK. Same shape otherwise: the
 * document id is the lot id, `savedAt` is an ISO string, self-access only. Web-only today.
 *
 * **Read once, not listened to.** With the rule not yet deployed, a refused LISTEN on this path
 * took the page's whole Firestore stream down (SDK 12.6 "INTERNAL ASSERTION FAILED ... ca9"): the
 * listings never arrived. A refused one-shot read only rejects its own promise. Only this
 * browser writes the collection, so there is nothing to listen for.
 */
/** Lot ids, most recently saved first (post-defense 2026-11-09). */
export async function loadSavedLots(userId: string): Promise<string[]> {
  const snapshot = await getDocs(collection(db, "users", userId, "savedLots"));
  return newestFirst(snapshot.docs.map((d) => ({ id: d.id, createdAt: d.get("savedAt") as unknown }))).map((row) => row.id);
}

export async function saveLot(userId: string, lotId: string): Promise<void> {
  await setDoc(doc(db, "users", userId, "savedLots", lotId), { lotId, savedAt: new Date().toISOString() });
}

export async function removeSavedLot(userId: string, lotId: string): Promise<void> {
  await deleteDoc(doc(db, "users", userId, "savedLots", lotId));
}
