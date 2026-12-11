import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_IMAGE_BYTES, MAX_MODEL_BYTES } from '@/lib/uploadLimits';

/**
 * `storage.rules` is the ACTUAL upload control. Everything in `uploadLimits.ts` is a courtesy that
 * anyone holding an ID token can skip by calling the Storage SDK directly -- the same shape as
 * Android signup once skipping the web password policy (D2).
 *
 * There is no build-time link between a TypeScript constant and a rules file, so these assertions
 * are the link, exactly as `passwordPolicy.test.ts` is the link across the two platforms.
 *
 * These tests parse the file rather than run the emulator, so they pin STRUCTURE, not behaviour.
 * They cannot tell you the rules deploy landed -- only re-fetching the live ruleset does that.
 */
const rules = readFileSync(join(process.cwd(), 'storage.rules'), 'utf8');

describe('storage.rules caps agree with uploadLimits.ts', () => {
  it('declares the same image cap', () => {
    expect(rules).toContain(`function maxImageBytes() { return ${MAX_IMAGE_BYTES / (1024 * 1024)} * 1024 * 1024; }`);
  });

  it('declares the same model cap', () => {
    expect(rules).toContain(`function maxModelBytes() { return ${MAX_MODEL_BYTES / (1024 * 1024)} * 1024 * 1024; }`);
  });
});

describe('every writable path is capped', () => {
  // The customer-writable path, and the reason this file exists: until 2026-08-29 any signed-in
  // customer could upload a file of any size and any type here from the shipped Android app.
  it('constrains customer writes under users/{userId} to capped images', () => {
    const block = rules.slice(rules.indexOf('match /users/{userId}'));
    const createUpdate = block.slice(block.indexOf('allow create, update'), block.indexOf('allow delete'));
    expect(createUpdate).toContain('isImageWithinCap()');
    expect(createUpdate).toContain('request.auth.uid == userId');
  });

  it('constrains staff writes to properties and furnitures by size', () => {
    for (const path of ['match /properties/{propertyId}', 'match /furnitures/{furnitureId}']) {
      const block = rules.slice(rules.indexOf(path));
      const createUpdate = block.slice(block.indexOf('allow create, update'), block.indexOf('allow delete'));
      expect(createUpdate).toContain('isStaff()');
      expect(createUpdate).toMatch(/isImageWithinCap\(\)\s*\|\|\s*isModelWithinCap\(\)/);
    }
  });

  it('still denies everything not explicitly matched', () => {
    expect(rules).toMatch(/match \/\{allPaths=\*\*\} \{\s*allow read, write: if false;/);
  });
});

describe('the traps this file has to stay clear of', () => {
  /**
   * A delete carries no `request.resource`, so a size or content-type check folded into a single
   * `allow write` silently turns "10MB cap" into "staff can no longer remove a file". Every cap
   * must therefore be scoped to create/update, and delete stated separately.
   */
  it('never gates a delete on request.resource', () => {
    const deletes = rules.split('\n').filter((line) => line.includes('allow delete'));
    expect(deletes.length).toBeGreaterThan(0);
    for (const line of deletes) {
      expect(line).not.toContain('request.resource');
      expect(line).not.toContain('WithinCap');
    }
  });

  /**
   * Models are capped by size only, on purpose. Browsers report a .glb as `application/octet-stream`
   * or as an empty string at least as often as `model/gltf-binary`, so a content-type allowlist here
   * would reject uploads that work today. The real check on model CONTENT reads the header bytes
   * (`glbValidation.ts`, and Android's `GlbValidation.kt`) -- content type is caller-supplied
   * metadata and never was evidence.
   */
  it('does not try to pin a content type on models', () => {
    const modelFn = rules.slice(rules.indexOf('function isModelWithinCap'));
    expect(modelFn.slice(0, modelFn.indexOf('}'))).not.toContain('contentType');
  });

  it('still requires a real image content type on images', () => {
    const imageFn = rules.slice(rules.indexOf('function isImageWithinCap'));
    expect(imageFn.slice(0, imageFn.indexOf('}'))).toContain("contentType.matches('image/.*')");
  });
});

/**
 * B87: the property AR models were world-readable.
 *
 * The regression these pin is not "someone deletes the `ar/` rule" -- it is someone TIDYING the
 * five sibling matches back into the one blanket `match /properties/{propertyId}/{allPaths=**}`
 * they replaced, which reads as an obvious simplification and silently republishes every model.
 *
 * They pin STRUCTURE, like everything else in this file. Only re-fetching the deployed ruleset
 * proves what is live, and a `curl` for a tokenless 403 proves it end to end.
 */
describe('B87: properties/{id}/ar is not public', () => {
  /** The body of a `match` block, by its exact header line. */
  const blockFor = (header: string): string => {
    const at = rules.indexOf(header);
    expect(at, `${header} is missing from storage.rules`).toBeGreaterThan(-1);
    const body = rules.slice(at + header.length);
    return body.slice(0, body.indexOf('}'));
  };

  it('has no blanket grant left under properties/{propertyId}', () => {
    // The exact rule that shipped the defect. A nested stricter match cannot claw this back,
    // because Storage rules OR -- so its ABSENCE is the control, not the presence of `ar/`.
    //
    // **Asserted against the file with COMMENTS STRIPPED, and that is not fussiness.** The
    // replacement block quotes the deleted rule verbatim while explaining why it went, so a
    // naive `not.toContain` fails on the documentation of the fix -- the better the comment,
    // the louder the false alarm. Same shape as the `next/image` and `onSnapshot` probes in
    // DEVELOPER_GUIDE.md, which each match a comment saying the count is zero.
    const code = rules.replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toContain('match /properties/{propertyId}/{allPaths=**}');
    // Control: the stripper must not be eating the rules themselves.
    expect(code).toContain('match /properties/{propertyId}/ar/{allPaths=**}');
  });

  it('requires a signed-in caller to read a model', () => {
    const ar = blockFor('match /properties/{propertyId}/ar/{allPaths=**} {');
    expect(ar).toContain('allow read: if isSignedIn();');
    expect(ar).not.toContain('allow read: if true;');
  });

  it('keeps the reduced preview and the marketing photos public', () => {
    // Gating these would restore the old behaviour by removing the alternative an anonymous
    // visitor is served INSTEAD of the real model.
    for (const header of [
      'match /properties/{propertyId}/preview/{allPaths=**} {',
      'match /properties/{propertyId}/gallery/{allPaths=**} {',
    ]) {
      expect(blockFor(header)).toContain('allow read: if true;');
    }
  });

  it('does not let a model at the top level inherit the public image grant', () => {
    // The hero is written as `image${ext}`, so the extension cannot be hardcoded and the match has
    // to be `{fileName}` -- which would otherwise cover a .glb dropped beside it.
    const top = blockFor('match /properties/{propertyId}/{fileName} {');
    expect(top).toContain("allow read: if !fileName.matches('.*\\\\.(glb|gltf)');");
  });

  it('keeps the staff upload area under properties/models out of public reach', () => {
    // `properties/models/{uid}/*.glb` -- the literal string `models` sits where a property id
    // belongs, which is why enumerating the real bucket found it and reading the code did not.
    expect(blockFor('match /properties/models/{allPaths=**} {')).toContain('allow read: if isStaff();');
  });

  it('control: blockFor fails loudly on a header that is not there', () => {
    expect(() => blockFor('match /properties/{propertyId}/nope/{allPaths=**} {')).toThrow();
  });
});
