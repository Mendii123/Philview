import type { Scene } from "@gltf-transform/core";
import {
  toArSpaceTransform,
  yRotationQuaternion,
  type FurniturePlacement,
} from "./interiorLayoutPreview";
import { normalizeLayoutToFloorFileFrame } from "./layoutFrame";
import { isProtectedModelPath, storageObjectPathFromUrl } from "./modelPreview";

export type BuildPreviewResult = {
  glb: Uint8Array;
  /** Placements successfully merged into the output. */
  resolvedCount: number;
  /**
   * Placements skipped -- missing from the catalog, their model failed to fetch or
   * parse, or (B82) a legacy placement whose frame cannot be classified because it
   * carries no creation time or no floor. Counted rather than silently dropped, the same rule mobile's
   * `planArReplay()` follows and the same reason (B35): a customer comparing "12 items
   * placed" against a preview showing 9 with no explanation reads as the preview
   * having lost their work, when it is really the catalog or network.
   */
  unresolvedCount: number;
};

type FetchBytes = (url: string) => Promise<Uint8Array>;

/**
 * **Firebase Storage sends no `Access-Control-Allow-Origin`, so fetching a GLB straight from it
 * from the browser is blocked by CORS every single time.** This is the reason `/api/glb-proxy`
 * exists, and `PropertyDetailPage` has always routed its `<model-viewer>` through it.
 *
 * This function did not, and that was the second of two faults that made C32 unusable from the day
 * it shipped: the layout never parsed (see `interiorLayoutData.ts`), and even once it did, every
 * model fetch died with *"Could not build the preview: Failed to fetch"*. Observed in a real
 * browser 2026-09-16:
 *
 *   Access to fetch at 'https://firebasestorage.googleapis.com/.../floor_3.glb' from origin
 *   'http://localhost:3000' has been blocked by CORS policy
 *
 * **Anything that fetches a Storage GLB from the browser has to go through the proxy.** The two
 * allowed hosts below are exactly the two `glb-proxy/route.ts` accepts; a non-Storage URL (a CDN,
 * a data URI, a test fixture) is passed through untouched so this stays testable without a server.
 */
export function toProxiedGlbUrl(url: string): string {
  if (!url) return url;
  const isFirebaseStorage =
    url.includes("firebasestorage.googleapis.com") || url.includes("storage.googleapis.com");
  return isFirebaseStorage ? `/api/glb-proxy?url=${encodeURIComponent(url)}` : url;
}

/**
 * B87: a property's own floor/whole model (`properties/{id}/ar/**`) is readable by signed-in users
 * only, and its download token is being removed from the public `properties/{id}` document. So
 * those models go through the proxy's AUTHENTICATED `?path=` mode with the Director's ID token --
 * the same route `PropertyDetailPage` uses -- with the token in the URL thrown away. Everything else
 * (furniture, previews, non-Storage fixtures) keeps `toProxiedGlbUrl`.
 */
export function glbRequestFor(url: string): { url: string; authenticated: boolean } {
  const objectPath = storageObjectPathFromUrl(url);
  if (objectPath && isProtectedModelPath(objectPath)) {
    return { url: `/api/glb-proxy?path=${encodeURIComponent(objectPath)}`, authenticated: true };
  }
  return { url: toProxiedGlbUrl(url), authenticated: false };
}

async function defaultFetchBytes(url: string): Promise<Uint8Array> {
  const request = glbRequestFor(url);
  const headers: Record<string, string> = {};
  if (request.authenticated) {
    const { auth } = await import("./firebaseClient");
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
  }
  const response = await fetch(request.url, { headers });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * One floor of a customer's layout, plus the two facts B82's legacy conversion needs: which
 * property it belongs to and the layout's own `placementFrame` marker (absent = legacy).
 */
export type PreviewFloorInput = {
  /** The `propertyLayouts/{propertyId}` document id. */
  propertyId: string;
  floorId: string;
  /** The layout document's marker, NOT the floor's -- a layout is in one frame as a whole. */
  placementFrame?: string;
  placements: FurniturePlacement[];
};

/**
 * Merges a property's floor model with every resolvable furniture placement into one
 * GLB, so a Director can view a customer's actual design in `<model-viewer>` instead
 * of approving a text summary blind (C32).
 *
 * `@gltf-transform/core` and `@gltf-transform/functions` are imported dynamically here,
 * never at module top level -- the exact shape of the 2026-09-04 production outage.
 * `@gltf-transform/functions` pulls in `ndarray-pixels`, which requires its own
 * mandatory `sharp`; a static import anywhere reachable from a server-rendered page
 * evaluates that chain on every SSR request. This module is written to run in the
 * Director's browser only (`fetch`, `WebIO`), and the dynamic import keeps it that way
 * even if a future refactor accidentally makes it reachable from a server component.
 *
 * The scene-graph technique (merge, wrap the merged scene's children in one transformed
 * Node, append to the base scene, dispose the now-empty merged scene) is
 * `@gltf-transform/functions`' own documented pattern for `mergeDocuments`, not
 * something invented here -- verified against the installed package's actual runtime
 * API (`Node.setTranslation`, not the stale `setPosition` its own doc comment shows).
 * `unpartition()` runs once at the end because a GLB embeds exactly one binary buffer,
 * and each merge otherwise leaves the target with one buffer per merged source.
 *
 * **B82: placements are converted into the floor-file frame first, then each model is
 * seated on its base.** The base GLB is that floor's own file -- the frame the editor saved
 * in -- so once a legacy B75-frame placement is converted, its y is the surface height in
 * this very model and needs no elevation term. The conversion is `layoutFrame.ts`'s frozen
 * table, never a measurement of this base GLB: the live asset can change under a saved
 * layout. A placement it cannot classify is counted as unresolved, never drawn at a guess.
 */
export async function buildInteriorLayoutPreviewGlb(
  basePropertyGlbUrl: string,
  floor: PreviewFloorInput,
  furnitureUrlById: Map<string, string>,
  fetchBytes: FetchBytes = defaultFetchBytes
): Promise<BuildPreviewResult> {
  const [{ WebIO }, { mergeDocuments, unpartition, getBounds }] = await Promise.all([
    import("@gltf-transform/core"),
    import("@gltf-transform/functions"),
  ]);
  const io = new WebIO();

  const normalization = normalizeLayoutToFloorFileFrame(
    {
      placementFrame: floor.placementFrame,
      floors: [{ floorId: floor.floorId, placements: floor.placements }],
    },
    floor.propertyId
  );
  // Placements whose frame cannot be decided are held out of the normalized floor; they are
  // counted, never drawn.
  const placements = normalization.document.floors[0].placements;

  const base = await io.readBinary(await fetchBytes(basePropertyGlbUrl));
  const baseScene = base.getRoot().listScenes()[0];
  if (!baseScene) {
    throw new Error("Base property model has no scene to place furniture into.");
  }

  const fetchCache = new Map<string, Promise<Uint8Array>>();
  const cachedFetch = (url: string): Promise<Uint8Array> => {
    let pending = fetchCache.get(url);
    if (!pending) {
      pending = fetchBytes(url);
      fetchCache.set(url, pending);
    }
    return pending;
  };

  let resolvedCount = 0;
  let unresolvedCount = normalization.unresolved.length;

  for (const placement of placements) {
    const url = furnitureUrlById.get(placement.furnitureId);
    if (!url) {
      unresolvedCount++;
      continue;
    }

    let sourceBytes: Uint8Array;
    try {
      sourceBytes = await cachedFetch(url);
    } catch {
      unresolvedCount++;
      continue;
    }

    let sourceScene: Scene | undefined;
    let mergedScene: Scene | undefined;
    let furnitureMinY = 0;
    try {
      const source = await io.readBinary(sourceBytes);
      sourceScene = source.getRoot().listScenes()[0];
      if (!sourceScene) {
        unresolvedCount++;
        continue;
      }
      // The model's own lowest point at scale 1, measured before the merge re-parents it.
      furnitureMinY = getBounds(sourceScene).min[1];
      const map = mergeDocuments(base, source);
      mergedScene = map.get(sourceScene) as Scene | undefined;
    } catch {
      unresolvedCount++;
      continue;
    }
    if (!mergedScene) {
      unresolvedCount++;
      continue;
    }

    const arTransform = toArSpaceTransform(placement.localTransform, { furnitureMinY });
    const wrapper = base
      .createNode(`placement-${placement.placementId}`)
      .setTranslation(arTransform.position)
      .setRotation(yRotationQuaternion(arTransform.rotationYDeg))
      .setScale([arTransform.scale, arTransform.scale, arTransform.scale]);
    for (const node of mergedScene.listChildren()) {
      wrapper.addChild(node);
    }
    baseScene.addChild(wrapper);
    mergedScene.dispose();
    resolvedCount++;
  }

  // A GLB embeds exactly one binary buffer; each mergeDocuments() call above leaves
  // the target with an extra one, so this consolidates before the final write.
  await base.transform(unpartition());

  return { glb: await io.writeBinary(base), resolvedCount, unresolvedCount };
}
