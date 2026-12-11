import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// Philip Grounded Core Plan: code under src/lib/philip/ is SERVER-ONLY. It holds the Admin data source,
// the model caller and the facts builder; imported from a component or any 'use client' module, it
// would ship to the browser and (through firebase-admin) break every route's server render, the same
// class of failure as the 2026-09-04 outage. The evaluation harness under scripts/philip/ is likewise
// never imported from src/.

const ROOT = path.resolve(__dirname, '../..');
const SRC = path.join(ROOT, 'src');

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === '__tests__' ? [] : walk(full);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(name) ? [full] : [];
  });

const files = walk(SRC);
const isClient = (source: string) => /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*['"]use client['"]/.test(source);
const PHILIP_IMPORT = /from\s+['"](?:@\/lib\/philip(?:\/[^'"]*)?|(?:\.\.?\/)+(?:lib\/)?philip(?:\/[^'"]*)?)['"]|import\(\s*['"]@\/lib\/philip/;
const HARNESS_IMPORT = /from\s+['"][^'"]*scripts\/philip[^'"]*['"]/;

describe('src/lib/philip is server-only', () => {
  it('scans a real source tree', () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files.some((f) => f.includes(`${path.sep}components${path.sep}`))).toBe(true);
  });

  // The directory, with its separator: a bare prefix would also exempt src/lib/philipChat.ts, which is
  // exactly the kind of helper a client component imports.
  const PHILIP_DIR = path.join(SRC, 'lib', 'philip') + path.sep;
  const API_DIR = path.join(SRC, 'app', 'api') + path.sep;

  it("no component and no 'use client' module imports it", () => {
    const offenders = files.filter((file) => {
      if (file.startsWith(PHILIP_DIR)) return false;
      const source = readFileSync(file, 'utf8');
      const inComponents = file.startsWith(path.join(SRC, 'components') + path.sep);
      return (inComponents || isClient(source)) && PHILIP_IMPORT.test(source);
    });
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  // A direct-import check is not enough: a plain src/lib helper with no 'use client' directive (for
  // example chatWidgetActions.ts) can import the core and be imported by the widget, and the rules and
  // the whole corpus would ship in the browser bundle. So the ONLY importers allowed are API routes.
  it('only API routes import it (so no shared helper can carry it into a client bundle)', () => {
    const importers = files.filter((file) => !file.startsWith(PHILIP_DIR) && PHILIP_IMPORT.test(readFileSync(file, 'utf8')));
    expect(importers.length).toBeGreaterThan(0);
    expect(importers.filter((file) => !file.startsWith(API_DIR)).map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it('the detector recognises the import forms it guards against', () => {
    expect(PHILIP_IMPORT.test("import { buildPhilipContext } from '@/lib/philip/context';")).toBe(true);
    expect(PHILIP_IMPORT.test('import x from "../lib/philip/rules";')).toBe(true);
    expect(PHILIP_IMPORT.test("const m = await import('@/lib/philip/facts');")).toBe(true);
    expect(PHILIP_IMPORT.test("import { openPhilipChat } from '@/lib/philipChat';")).toBe(false);
    expect(isClient("'use client';\nimport x from 'y';")).toBe(true);
    expect(isClient("// note\n\"use client\";")).toBe(true);
  });

  it('nothing under src/ imports the evaluation harness', () => {
    const offenders = files.filter((file) => HARNESS_IMPORT.test(readFileSync(file, 'utf8')));
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });
});
