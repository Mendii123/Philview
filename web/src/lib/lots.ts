import { positiveLotMeasure } from './lotPricing';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebaseClient";
import type { LotShape } from "./lotGeometry";
import { lotDocId } from "./lotTrace";
import { isLotStatus, type LotStatus } from "./lotPricing";

// The status vocabulary, the estate rate and lotTotalPrice live in ./lotPricing (pure, so Philip's
// server-side facts can quote them without the client SDK). Re-exported so no import changes.
export { LOT_STATUSES, ESTATE_DEFAULT_PRICE_PER_SQM, lotDeleteBlock, lotTotalPrice } from "./lotPricing";
export type { LotStatus } from "./lotPricing";

/**
 * A parcel in Malolos Heights Estate.
 *
 * **A lot is not a property, and merging them would be a real defect.** `properties/` holds 8
 * records — *Villa Hasen*, *Zulueta*, *Tierra Vista* — which are **house designs**, each with a
 * single point coordinate and its own status. The estate has 17 blocks containing hundreds of
 * parcels. A design can be built on many parcels, so selling a design must never mark a parcel
 * sold. Different cardinality, different lifecycle, separate collection.
 *
 * `status` is deliberately lower-cased and a different union from `Property['status']`
 * (`Available | Reserved | Sold`) so the two are visibly distinct in code and cannot be passed
 * to each other by accident. `not-available` has no property equivalent: it covers a parcel that
 * exists in this collection but has been withdrawn from sale.
 *
 * Amenity land — the three parks, the community clubhouse, the road lots — is **not** modelled as
 * `not-available`. It simply has no document, and the map treats anything without one as plain
 * plan artwork. Seeding hundreds of documents to express "not clickable" when absence already
 * expresses it for free would be the wrong trade.
 */
export interface Lot {
  id: string;
  /** Circled block number on the plan, 5..21. All 16 seeded lots carry one as of 2026-09-13
   *  (blocks 8, 14, 15, 16, 19). Still nullable on purpose: only block 8's column was legible on
   *  the supplied plan, the other 11 came from PMDI by hand, and a lot added later may again
   *  arrive without one. Inventing a block is worse than null. */
  block: number | null;
  /** String, not number: the plan really does carry 12-A .. 12-K. */
  number: string;
  areaSqm: number | null;
  status: LotStatus;
  pricePerSqm: number | null;
  /** Optional link to a `properties/` doc — the house design offered on this parcel. */
  propertyId: string | null;
  shape: LotShape;
  /** "accountant-map" for a lot added with Add a lot; only those can be removed by the Accountant. */
  source?: string;
  updatedAt?: string;
  updatedBy?: string;
}

const COLLECTION = "lots";

const isStatus = isLotStatus;

/**
 * Decode the stored polygon.
 *
 * **Firestore stores the points FLAT — `[x1, y1, x2, y2, ...]` — because a Firestore array
 * cannot contain another array.** Writing `[[x, y], ...]` is rejected outright with
 * *"Property shape contains an invalid nested entity"*. Flat was chosen over an array of
 * `{x, y}` maps for half the document size and for having no field names that could drift
 * between the web decoder and the Android one.
 *
 * An odd-length array is truncated rather than throwing: a half-written point is bad data, and
 * a lot that draws slightly wrong is still better than a map that renders nothing. Anything
 * under three points is treated as unrenderable and counted by the view.
 */
const toShape = (raw: unknown): LotShape => {
  if (!raw || typeof raw !== "object") return { points: [] };
  const flat = (raw as { points?: unknown }).points;
  if (!Array.isArray(flat)) return { points: [] };

  const points: LotShape["points"] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const x = flat[i];
    const y = flat[i + 1];
    if (typeof x !== "number" || typeof y !== "number") continue;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    points.push([x, y]);
  }
  return { points };
};

const mapDoc = (d: { id: string; data: (options?: { serverTimestamps?: 'estimate' }) => Record<string, unknown> }): Lot => {
  const data = d.data({ serverTimestamps: 'estimate' });
  const block = data.block;
  return {
    id: d.id,
    block: typeof block === "number" && Number.isFinite(block) ? block : null,
    number: typeof data.number === "string" ? data.number : String(data.number ?? ""),
    areaSqm: positiveLotMeasure(data.areaSqm),
    // An unrecognised status must not render as available — that would offer a sold parcel
    // for sale. `not-available` is the safe failure.
    status: isStatus(data.status) ? data.status : "not-available",
    pricePerSqm: positiveLotMeasure(data.pricePerSqm),
    propertyId: typeof data.propertyId === "string" ? data.propertyId : null,
    shape: toShape(data.shape),
    source: typeof data.source === "string" ? data.source : undefined,
    updatedAt: (data.updatedAt as string) || undefined,
    updatedBy: (data.updatedBy as string) || undefined,
  };
};

/**
 * Live lots. Sorted in JS, not in the query — the repo-wide pattern, and the reason there is no
 * `firestore.indexes.json`: a `where(...) + orderBy(...)` would throw `FAILED_PRECONDITION` at
 * runtime and need a composite index that exists only in the project, invisible to review.
 * The collection is 16 documents, so client-side sorting costs nothing.
 */
export function subscribeToLots(
  onUpdate: (lots: Lot[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTION),
    (snapshot) => {
      const lots = snapshot.docs.map(mapDoc);
      lots.sort(
        (a, b) =>
          (a.block ?? Number.MAX_SAFE_INTEGER) - (b.block ?? Number.MAX_SAFE_INTEGER) ||
          a.number.localeCompare(b.number, undefined, { numeric: true })
      );
      onUpdate(lots);
    },
    (error) => onError?.(error)
  );
}


export const LOT_ALREADY_ADDED = "That block and lot number is already on the map.";

/**
 * A lot the Accountant added by clicking the plan (`AddLotDialog`). Same fields and id as
 * `seed-lots.js`, so every map, Philip and Android read it like any other lot. Refuses an id already
 * in use: a create here would otherwise overwrite that lot's status and link.
 */
export async function createLot(
  input: { block: number; number: string; areaSqm: number; status: LotStatus; propertyId: string | null; shape: LotShape },
  updatedBy: string
): Promise<void> {
  if (!Number.isFinite(input.areaSqm) || input.areaSqm <= 0) throw new Error('Enter a lot area greater than zero in square metres.');
  const ref = doc(db, COLLECTION, lotDocId(input.block, input.number));
  await runTransaction(db, async (tx) => {
    if ((await tx.get(ref)).exists()) throw new Error(LOT_ALREADY_ADDED);
    tx.set(ref, {
      block: input.block,
      number: input.number,
      areaSqm: input.areaSqm,
      status: input.status,
      pricePerSqm: null,
      propertyId: input.propertyId,
      // Flat, for the reason in `toShape`.
      shape: { points: input.shape.points.flat() },
      source: "accountant-map",
      updatedBy,
      updatedAt: serverTimestamp(),
    });
  });
}

/** `firestore.rules` lets the Accountant delete only what `lotDeleteBlock()` passes. */
export async function deleteLot(lotId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTION, lotId));
}

/** Staff-only in `firestore.rules`; the UI gates on role as well so the control is not the
 *  error message. */
export async function updateLotStatus(
  lotId: string,
  status: LotStatus,
  updatedBy: string
): Promise<void> {
  await updateDoc(doc(db, COLLECTION, lotId), {
    status,
    updatedBy,
    updatedAt: serverTimestamp(),
  });
}
