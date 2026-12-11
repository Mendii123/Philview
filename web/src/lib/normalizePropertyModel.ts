import type { WebIO as WebIOType, Document } from '@gltf-transform/core';

/**
 * B68 — normalise a property GLB's materials before it reaches Storage.
 *
 * WHY THIS EXISTS. Every property model uploaded before 2026-09-01 came out of
 * SimLab as **spec-gloss primary**: `KHR_materials_pbrSpecularGlossiness` on every
 * material, with a core `pbrMetallicRoughness` fallback the exporter left at
 * `metallicFactor: 0.5`.
 *
 * Unity's glTF importer supports spec-gloss, so the 3D furniture editor rendered
 * those models correctly and nothing looked wrong there. **Filament/SceneView —
 * what the Android AR viewer uses — does not.** It falls back to the core block,
 * and a half-metal surface under the AR scene's neutral IBL reflects flat grey,
 * which buries the base-colour texture underneath. The result on a customer's
 * phone was a flat white massing model instead of a textured house: the whole
 * point of the AR feature, lost, on models whose textures were present and
 * embedded the entire time.
 *
 * All 22 existing models were converted and re-uploaded on 2026-09-01. This
 * function is the other half of that fix — without it the next model drop
 * reintroduces the bug, exactly as the furniture pipeline bakes scale at
 * preparation time rather than trusting the app to correct it later.
 *
 * FAIL-OPEN, DELIBERATELY. Any failure here returns the original bytes rather
 * than throwing. A staff member uploading a property must never be blocked by a
 * transform problem: the downside of shipping an unconverted model is a known,
 * repairable rendering defect, while the downside of a hard failure is that the
 * property cannot be created at all. Same asymmetry the Unity availability gate
 * is built on.
 *
 * `@gltf-transform/core` and `@gltf-transform/functions` are imported dynamically
 * inside `normalizePropertyModel`, never at module top level. This module is only
 * ever called from a browser event handler (it uses `WebIO` and the DOM `File`
 * type), but its only caller, `AccountantDashboard`, is a `'use client'` component
 * that Next still server-renders on first load. A static top-level import here
 * took down the whole site on 2026-09-04: `@gltf-transform/functions` pulls in
 * `ndarray-pixels`, which requires its own `sharp` unconditionally, and that
 * `sharp` copy's native binary went missing in the App Hosting build the same way
 * `next`'s own optional `sharp` did — so every SSR request evaluated this import
 * and crashed with `ERR_DLOPEN_FAILED`, not just property uploads. Loading it
 * lazily keeps the whole dependency graph out of the server module tree; if the
 * dynamic import itself ever fails, the existing try/catch below falls back to
 * the original bytes exactly as it already does for every other failure here.
 */

export type NormalizeResult = {
  /**
   * Bytes to upload, or `null` meaning "upload the original File unchanged".
   *
   * `null` is not the same as an empty array and the distinction is load-bearing:
   * an empty `Uint8Array` uploaded happily as a zero-byte model would be far worse
   * than skipping the conversion. Callers must treat `null` as "use the File".
   */
  data: Uint8Array | null;
  /** True when the metal/rough conversion actually ran and produced output. */
  converted: boolean;
  /** Set when conversion was skipped; safe to log, never shown to the customer. */
  reason?: string;
};

/** Materials whose `metallicFactor` is above this are suspect for architecture. */
const ARCHITECTURAL_METALLIC_CEILING = 0;

/**
 * Convert spec-gloss materials to metallic-roughness and force architectural
 * surfaces fully dielectric.
 *
 * `metalRough()` rewrites the material model; it does not by itself guarantee
 * `metallicFactor: 0`. We set it explicitly afterwards because that is the value
 * that actually fixes the render — a converted model still reading 0.5 would look
 * exactly as wrong as before.
 */
async function convert(
  io: WebIOType,
  bytes: Uint8Array,
  metalRough: () => Parameters<Document['transform']>[0]
): Promise<Uint8Array> {
  const document: Document = await io.readBinary(bytes);
  await document.transform(metalRough());

  for (const material of document.getRoot().listMaterials()) {
    material.setMetallicFactor(ARCHITECTURAL_METALLIC_CEILING);
  }

  return io.writeBinary(document);
}

export async function normalizePropertyModel(file: File): Promise<NormalizeResult> {
  let original: Uint8Array;
  try {
    original = new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    // Cannot even read the file. Return null, NOT an empty array — the caller
    // must fall back to uploading the original File rather than zero bytes.
    return { data: null, converted: false, reason: describe(error) };
  }

  try {
    const [{ WebIO }, { metalRough }] = await Promise.all([
      import('@gltf-transform/core'),
      import('@gltf-transform/functions'),
    ]);
    const data = await convert(new WebIO(), original, metalRough);
    return { data, converted: true };
  } catch (error) {
    return { data: original, converted: false, reason: describe(error) };
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
