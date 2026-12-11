import { describe, it, expect } from 'vitest';
import { Document, WebIO } from '@gltf-transform/core';
import { normalizePropertyModel } from '@/lib/normalizePropertyModel';

/**
 * B68 — property models reached AR looking like flat white massing blocks while the
 * Unity editor rendered the very same file correctly. Cause: SimLab exports them
 * spec-gloss primary with a core `pbrMetallicRoughness` fallback left at
 * `metallicFactor: 0.5`. Unity's importer reads spec-gloss; Filament/SceneView does
 * not, so AR renders the half-metal fallback and the neutral IBL washes the texture
 * out entirely.
 *
 * All 22 live models were converted and re-uploaded on 2026-09-01. This module is the
 * ingest half, so the next model drop cannot reintroduce it. These tests pin the two
 * properties that actually matter:
 *
 *   1. metallicFactor really ends up 0 — a "converted" model still reading 0.5 would
 *      look exactly as broken as before, so asserting the transform *ran* is not
 *      enough.
 *   2. it FAILS OPEN — a staff member must never be blocked from creating a property
 *      because a transform threw. Shipping an unconverted model is a repairable
 *      rendering defect; a hard failure means the property cannot be created at all.
 *
 * The `null` vs empty-array distinction is deliberately pinned too. An earlier draft
 * returned an empty Uint8Array on read failure, which the caller would have uploaded
 * as a zero-byte model — strictly worse than skipping the conversion.
 */

async function glbWithMetallic(metallicFactor: number): Promise<Uint8Array> {
  const document = new Document();
  const material = document
    .createMaterial('wall')
    .setMetallicFactor(metallicFactor)
    .setRoughnessFactor(0.5);
  const buffer = document.createBuffer();
  const position = document
    .createAccessor()
    .setType('VEC3')
    .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
    .setBuffer(buffer);
  const primitive = document.createPrimitive().setAttribute('POSITION', position).setMaterial(material);
  const mesh = document.createMesh('slab').addPrimitive(primitive);
  const node = document.createNode('slab').setMesh(mesh);
  document.createScene('scene').addChild(node);
  return new WebIO().writeBinary(document);
}

async function metallicFactorsOf(bytes: Uint8Array): Promise<number[]> {
  const document = await new WebIO().readBinary(bytes);
  return document
    .getRoot()
    .listMaterials()
    .map((material) => material.getMetallicFactor());
}

function fileFrom(bytes: Uint8Array, name = 'whole.glb'): File {
  return new File([bytes as BlobPart], name, { type: 'model/gltf-binary' });
}

describe('normalizePropertyModel', () => {
  it('forces metallicFactor to 0 — the value that actually fixes the AR render', async () => {
    const input = await glbWithMetallic(0.5);
    expect(await metallicFactorsOf(input)).toEqual([0.5]);

    const result = await normalizePropertyModel(fileFrom(input));

    expect(result.converted).toBe(true);
    expect(result.data).not.toBeNull();
    expect(await metallicFactorsOf(result.data as Uint8Array)).toEqual([0]);
  });

  it('leaves an already-correct model at 0 rather than disturbing it', async () => {
    const input = await glbWithMetallic(0);

    const result = await normalizePropertyModel(fileFrom(input));

    expect(result.converted).toBe(true);
    expect(await metallicFactorsOf(result.data as Uint8Array)).toEqual([0]);
  });

  it('fails open on a file that is not a GLB, returning the original bytes', async () => {
    const notAModel = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

    const result = await normalizePropertyModel(fileFrom(notAModel, 'broken.glb'));

    expect(result.converted).toBe(false);
    expect(result.reason).toBeTruthy();
    expect(result.data).toEqual(notAModel);
  });

  it('never returns an empty buffer as if it were a model', async () => {
    // The failure mode this guards: returning `new Uint8Array()` on error would be
    // uploaded as a zero-byte GLB, which is worse than not converting at all.
    const result = await normalizePropertyModel(fileFrom(new Uint8Array([0, 0, 0, 0])));

    expect(result.data === null || (result.data as Uint8Array).byteLength > 0).toBe(true);
  });
});
