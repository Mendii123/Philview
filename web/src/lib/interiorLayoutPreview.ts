/**
 * C32 — the shared vocabulary for previewing a customer's submitted furniture layout as
 * one merged 3D model, so a Director can see a design instead of approving it blind.
 *
 * This is a plain TypeScript mirror of the mobile app's own layout contract
 * (`domain/editor/model/PropertyLayoutDocument.kt`), not a redefinition of it -- the two
 * must stay in step, since a placement's `localTransform` means whatever the Unity
 * editor and the native fallback editor both wrote it to mean.
 */

export type Vec3 = { x: number; y: number; z: number };

export type Transform3D = {
  position: Vec3;
  rotationEulerDeg: Vec3;
  scale: Vec3;
};

export type FurniturePlacement = {
  placementId: string;
  furnitureId: string;
  floorId: string;
  localTransform: Transform3D;
  /** Decides a legacy placement's frame (B82) -- see `layoutFrame.ts`. */
  createdAtEpochMs?: number;
};

export type FloorLayoutDocument = {
  floorId: string;
  placements: FurniturePlacement[];
};

export type PropertyLayoutDocument = {
  layoutId: string;
  propertyId: string;
  lastActiveFloorId: string;
  floors: FloorLayoutDocument[];
  /** 2 for a layout written under the floor-file contract (B82); absent or 1 on older writes. */
  schemaVersion?: number;
  /** `"floor-file"` under the B82 contract; absent means legacy. See `layoutFrame.ts`. */
  placementFrame?: string;
};

/** Where one furniture item ends up in AR/glTF space -- both are right-handed, Y-up. */
export type ArSpaceTransform = {
  position: [number, number, number];
  rotationYDeg: number;
  scale: number;
};

/**
 * Converts one placement from the editor's Unity space into AR/glTF space.
 *
 * This ports the handedness and seating rules of mobile's `resolveArPlacementTransform`
 * (`util/ArReplay.kt`), on purpose -- a web preview that used a different formula would
 * render a design that looks different from what the customer's own AR view shows, which
 * defeats the point of a preview. GLTFast negates X on Unity import, so this negates it
 * back; negating Y rotation compensates for the resulting handedness flip. Z is unchanged.
 *
 * **The input must already be in the floor-file frame** (B82 -- run the layout through
 * `normalizeLayoutToFloorFileFrame` first). Then the saved y is the height of the item's base
 * (the surface it stands on, or its bottom edge when it hangs on a wall or ceiling, since
 * v1.11.25), in the same frame as the floor GLB this preview is built on, so there
 * is **no floor-elevation term**: the floor file already carries storey height, and adding
 * one is the double count B82 removed from AR's whole-house view.
 *
 * **Seated on its base, not its pivot** (B82): Unity places a model's lowest point on the
 * saved y, so `furnitureMinY` -- the model's own lowest point at scale 1 -- lifts the pivot
 * by `-furnitureMinY * scale`. Without it a mid-pivot model sank into the floor.
 *
 * Deliberately narrow, matching what the editors actually write: only Y rotation and a
 * uniform scale. Unity assigns and reads back only `rotationEulerDeg.y` and writes
 * `Vec3(s, s, s)`; the native editor does the same with `.copy(y = ...)`. If either
 * editor ever starts writing tilt or non-uniform scale, this silently drops it exactly
 * as `ArReplayTest` pins on the mobile side -- keep the two in step if that changes.
 * Mobile additionally normalises size against a catalog footprint, which web cannot (Q55).
 */
export function toArSpaceTransform(
  local: Transform3D,
  { furnitureMinY = 0 }: { furnitureMinY?: number } = {}
): ArSpaceTransform {
  const uniformScale =
    Number.isFinite(local.scale.x) && local.scale.x > 0 ? local.scale.x : 1;
  // A model with no mesh has infinite bounds; seat it at its pivot rather than emit NaN.
  const baseOffset = Number.isFinite(furnitureMinY) ? furnitureMinY * uniformScale : 0;
  return {
    // `+ 0` normalises a `-0` result (e.g. negating an input `0`) to `+0` -- purely
    // cosmetic for rendering, but `-0` compares unequal to `0` under strict
    // deep-equality and would be a confusing thing to find in a logged transform.
    position: [-local.position.x + 0, local.position.y - baseOffset + 0, local.position.z],
    rotationYDeg: -local.rotationEulerDeg.y + 0,
    scale: uniformScale,
  };
}

/** A quaternion [x, y, z, w] for a rotation of `degrees` about the Y axis only. */
export function yRotationQuaternion(degrees: number): [number, number, number, number] {
  const halfAngleRad = (degrees * Math.PI) / 360;
  return [0, Math.sin(halfAngleRad), 0, Math.cos(halfAngleRad)];
}

/**
 * Picks the floor to preview: the one named, falling back to the layout's own
 * `lastActiveFloorId`, falling back to the first floor the document has. Never throws
 * on an empty `floors` array -- callers see `undefined` and can say "nothing to
 * preview" rather than crash, the same asymmetry `normalizePropertyModel`'s fail-open
 * design and the Unity host's own blank-floor guard both use.
 */
export function selectPreviewFloor(
  doc: PropertyLayoutDocument,
  floorId?: string
): FloorLayoutDocument | undefined {
  if (floorId) {
    return doc.floors.find((f) => f.floorId === floorId) ?? doc.floors[0];
  }
  return doc.floors.find((f) => f.floorId === defaultPreviewFloorId(doc)) ?? doc.floors[0];
}

/**
 * Which floor a Director should land on when they open a preview.
 *
 * **Deliberately NOT just `lastActiveFloorId`.** That field records where the *customer* last had
 * the editor open, which is frequently a floor they were only passing through. A customer who
 * furnished floors 1 and 3 but closed the editor on floor 2 would show the Director an **empty
 * room**, and a Director who approves or rejects on that has reviewed nothing. Observed in the one
 * real production layout on 2026-09-16: three floors, two of them empty.
 *
 * So: prefer the customer's last active floor **when it actually has placements**, otherwise the
 * first floor that does, otherwise fall back to their last active floor so an entirely empty layout
 * still renders the building rather than nothing.
 */
export function defaultPreviewFloorId(doc: PropertyLayoutDocument): string {
  const lastActive = doc.floors.find((f) => f.floorId === doc.lastActiveFloorId);
  if (lastActive && lastActive.placements.length > 0) return lastActive.floorId;
  const firstFurnished = doc.floors.find((f) => f.placements.length > 0);
  if (firstFurnished) return firstFurnished.floorId;
  return lastActive?.floorId ?? doc.floors[0]?.floorId ?? '';
}

/** Human label for a floor id like `floor_3`, for a selector a Director reads. */
export function floorLabel(floorId: string): string {
  const match = /^floor[_-]?(\d+)$/i.exec(floorId.trim());
  return match ? `Floor ${match[1]}` : floorId;
}
