import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Coding Standards: no native <select> (it ignores the theme -- white-on-white in dark mode) and no
 * bare file input (the browser's "Choose File / No file chosen" is the one unstyled control left on
 * the accountant's property form). The 2026-09-26 UI audit found 4 of the first and 8 of the second.
 * Selects go through shadcn `Select`; file pickers through `FileInput`, which keeps a real, visually
 * hidden <input type="file"> for keyboard and screen-reader users.
 */
const ROOT = join(process.cwd(), 'src', 'components');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const full = join(dir, f);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith('.tsx') ? [full] : [];
  });
const files = walk(ROOT).filter((f) => !f.includes(`${join('components', 'ui')}`));
const rel = (f: string) => f.slice(ROOT.length + 1).split('\\').join('/');

const NATIVE_SELECT = /<select\b/;
const FILE_INPUT = /type=["']file["']/;

describe('form controls go through the design system', () => {
  it('the patterns match what they are meant to catch (control)', () => {
    expect(NATIVE_SELECT.test('<select value={x}>')).toBe(true);
    expect(NATIVE_SELECT.test('<SelectTrigger>')).toBe(false);
    expect(FILE_INPUT.test('<input type="file" accept="image/*" />')).toBe(true);
  });

  it('no native <select> outside components/ui', () => {
    expect(files.filter((f) => NATIVE_SELECT.test(readFileSync(f, 'utf8'))).map(rel)).toEqual([]);
  });

  it('no file input outside FileInput.tsx', () => {
    expect(files.filter((f) => !f.endsWith('FileInput.tsx') && FILE_INPUT.test(readFileSync(f, 'utf8'))).map(rel)).toEqual([]);
  });
});
