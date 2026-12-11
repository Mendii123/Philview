import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the one thesis-scope constraint that has a mechanical check: **§14 puts "AR support on web
 * browsers" out of scope.** AR is mobile-only by constraint, because it needs the phone camera.
 *
 * Two layers, and they fail for different reasons on purpose:
 *
 * 1. **No AR attribute is declared** in `src/types/model-viewer.d.ts`. That declaration file is a
 *    closed allowlist, so an undeclared attribute is already a `tsc` error — this test protects the
 *    allowlist itself, which `tsc` cannot do. Until 2026-09-14 `ar`, `ar-modes` and `ar-scale` were
 *    declared, so `<model-viewer ar>` would have typechecked clean and shipped AR to web silently.
 * 2. **No source file actually uses one.** Belt and braces: if someone re-adds a declaration, this
 *    still fails on the call site.
 *
 * Reads the files as source text rather than importing them — `model-viewer.d.ts` is an ambient
 * declaration with no runtime export, and the components pull in the Firebase client at module
 * scope. Same reason the rules suites parse `firestore.rules`.
 */

const ROOT = process.cwd();
const DECL = join(ROOT, 'src', 'types', 'model-viewer.d.ts');

/** The attributes that would turn `<model-viewer>` into an AR surface. */
const AR_ATTRIBUTES = ['ar', 'ar-modes', 'ar-scale', 'ar-placement', 'xr-environment'];

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '__tests__') continue;
      sourceFiles(full, acc);
    } else if (/\.tsx?$/.test(entry) && !entry.endsWith('.d.ts')) {
      // `.d.ts` files declare the element, they never render one -- and `model-viewer.d.ts`'s own
      // header quotes `<model-viewer ar>` while explaining why that must not typecheck, which the
      // tag scan below would otherwise read as a call site. The declaration is covered by the
      // first test instead.
      acc.push(full);
    }
  }
  return acc;
}

describe('AR is out of scope on web (scope §14)', () => {
  const declaration = readFileSync(DECL, 'utf8');

  it('declares no AR attribute in the model-viewer JSX allowlist', () => {
    for (const attr of AR_ATTRIBUTES) {
      // Matches `ar?:` and `'ar-modes'?:` but not `'auto-rotate'?:` -- anchored on the property
      // position so a substring elsewhere in the file (prose, a comment) cannot trip it.
      const declared = new RegExp(`^\\s*'?${attr}'?\\?:`, 'm').test(declaration);
      expect(declared, `\`${attr}\` must not be declared -- scope §14 puts AR-on-web out of scope`)
        .toBe(false);
    }
  });

  it('still declares the non-AR attributes both call sites actually use', () => {
    // The control for the test above. Without this, deleting the whole file would pass.
    for (const attr of ['camera-controls', 'auto-rotate', 'shadow-intensity']) {
      expect(new RegExp(`^\\s*'?${attr}'?\\?:`, 'm').test(declaration), `\`${attr}\` missing`)
        .toBe(true);
    }
  });

  it('no source file sets an AR attribute on a model-viewer element', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(join(ROOT, 'src'))) {
      const text = readFileSync(file, 'utf8');
      if (!text.includes('<model-viewer')) continue;
      // Only inspect the element's own attribute span, so the word "ar" in surrounding prose or an
      // identifier like `arModels` cannot produce a false positive.
      for (const tag of text.match(/<model-viewer[\s\S]*?>/g) ?? []) {
        for (const attr of AR_ATTRIBUTES) {
          if (new RegExp(`(^|\\s)${attr}(=|\\s|>|$)`).test(tag)) {
            offenders.push(`${file.replace(ROOT, '')}: ${attr}`);
          }
        }
      }
    }
    expect(offenders, 'AR attributes on web are out of scope (§14)').toEqual([]);
  });
});
