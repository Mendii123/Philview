import { doc, getDoc, collection, getDocs } from "firebase/firestore";
import { db } from "./firebaseClient";
import type { PropertyLayoutDocument } from "./interiorLayoutPreview";

/**
 * C32 -- read-side for the layout preview. Kept separate from `interiorLayoutPreview.ts`
 * (pure math, no Firestore) and `buildInteriorLayoutPreviewGlb.ts` (gltf-transform, no
 * Firestore) so each file's tests mock only what that file actually touches.
 */

/**
 * Reads a customer's saved layout for one property. Rules already grant this to a
 * privileged Director (`isSelf(userId) || isPrivileged()` on
 * `users/{userId}/propertyLayouts/{propertyId}` -- the same grant a Director needs to
 * approve a design already covers viewing it). Returns `null` for "no saved layout yet",
 * never throws for that case -- only a genuine read failure (permission, network) throws,
 * matching the `LayoutStore` seam's `data == null && error == null` convention on mobile.
 */
export async function fetchPropertyLayoutDocument(
  userId: string,
  propertyId: string
): Promise<PropertyLayoutDocument | null> {
  const snap = await getDoc(doc(db, "users", userId, "propertyLayouts", propertyId));
  if (!snap.exists()) return null;
  const raw = snap.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>;

  // **The layout arrives as a SERIALIZED JSON STRING in `layoutJson`, not as document fields.**
  // Android is the only writer: `FirestoreLayoutStore.kt:62` writes `"layoutJson" to serialized`
  // and reads it back with `doc.getString("layoutJson")`. Until 2026-09-16 this function read
  // `data.floors` as a top-level field, which NEVER exists on a real document, so it returned
  // `null` for every customer and the Director's preview always said "no saved layout". The unit
  // test did not catch it because it mocked the flat shape this code expected -- a mock is only as
  // good as the contract it was copied from, and nothing in this repo can see the Kotlin.
  const parsed = parseLayoutJson(raw.layoutJson);

  // A document written with the fields inline is still accepted: it costs one `??` and means a
  // future non-Android writer does not silently read as "no layout" the way Android just did.
  const source = parsed ?? (raw as Partial<PropertyLayoutDocument>);
  if (!Array.isArray(source.floors)) return null;

  return {
    layoutId: typeof source.layoutId === "string" ? source.layoutId : snap.id,
    propertyId: typeof source.propertyId === "string" ? source.propertyId : propertyId,
    lastActiveFloorId:
      typeof source.lastActiveFloorId === "string" ? source.lastActiveFloorId : "",
    // Placements (and their `createdAtEpochMs`) pass through as stored. The B82 frame marker is
    // read from the JSON, like Android's loader does, and is never invented here: an absent
    // marker is what tells `layoutFrame.ts` the layout is legacy and may need converting.
    floors: source.floors,
    ...(typeof source.schemaVersion === "number" ? { schemaVersion: source.schemaVersion } : {}),
    ...(typeof source.placementFrame === "string" ? { placementFrame: source.placementFrame } : {}),
  };
}

/**
 * Parses the `layoutJson` string Android writes. Returns `null` for anything unusable -- absent,
 * not a string, malformed JSON, or not an object -- so the caller falls back rather than throwing.
 * A corrupt layout must read as "nothing to preview", never as a crashed Approvals page.
 */
function parseLayoutJson(value: unknown): Partial<PropertyLayoutDocument> | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Partial<PropertyLayoutDocument>;
  } catch {
    return null;
  }
}

/**
 * The property's own base model URL for one floor: that floor's own `arModels` entry and
 * nothing else.
 *
 * **B82: `whole` is served only for `floorId === "whole"`.** A placement is saved in the
 * frame of the exact file the editor loaded for its floor, and a floor_N file is not in
 * whole.glb's frame (six of the seven production properties re-origin their floor files by
 * up to ~5 units). Drawing floor_N furniture on whole.glb therefore misplaced every item,
 * which is worse than showing no model. A property with no floor_N models is edited on its
 * whole.glb under floorId `"whole"` (mobile's `toFallbackPropertyModel`), so that case is
 * the floor's own entry and still previews.
 */
export async function fetchPropertyFloorModelUrl(
  propertyId: string,
  floorId: string
): Promise<string | undefined> {
  const snap = await getDoc(doc(db, "properties", propertyId));
  if (!snap.exists()) return undefined;
  const arModels = (snap.data({ serverTimestamps: 'estimate' }) as { arModels?: Record<string, { url?: unknown }> }).arModels;
  if (!arModels || typeof arModels !== "object") return undefined;
  const forFloor = arModels[floorId]?.url;
  return typeof forFloor === "string" && forFloor ? forFloor : undefined;
}

/** `furnitureId -> model URL`, for resolving every placement in one pass. */
export async function fetchFurnitureModelUrlMap(): Promise<Map<string, string>> {
  const snap = await getDocs(collection(db, "furnitures"));
  const map = new Map<string, string>();
  for (const d of snap.docs) {
    const data = d.data({ serverTimestamps: 'estimate' }) as { modelUrl?: unknown; glbUrl?: unknown };
    const url =
      (typeof data.modelUrl === "string" && data.modelUrl) ||
      (typeof data.glbUrl === "string" && data.glbUrl) ||
      undefined;
    if (url) map.set(d.id, url);
  }
  return map;
}
