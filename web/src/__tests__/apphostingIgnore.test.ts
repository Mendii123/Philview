import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// 2026-10-03: the first deploy of the Philip Grounded Core failed in Cloud Build with TS2307,
// because firebase.json's apphosting.ignore dropped the whole eval/ folder from the upload while
// two src/__tests__ files import its JSON, and `next build` type-checks every file under src/.
// CI never saw it (CI has the whole repo). This pins that nothing src/ imports is left out.

const ROOT = path.resolve(__dirname, '../..');
const ignore: string[] = JSON.parse(readFileSync(path.join(ROOT, 'firebase.json'), 'utf8')).apphosting.ignore;

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
  });

const ignored = (relative: string) => {
  const parts = relative.split('/');
  return ignore.some((entry) => !entry.includes('*') && (relative === entry || relative.startsWith(`${entry}/`) || parts[0] === entry));
};

describe('App Hosting upload', () => {
  it('ships every repo file that a file under src/ imports by a relative path outside src/', () => {
    const missing: string[] = [];
    for (const file of walk(path.join(ROOT, 'src'))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
        const target = path.relative(ROOT, path.resolve(path.dirname(file), m[1])).split(path.sep).join('/');
        if (target.startsWith('src/') || target.startsWith('..')) continue;
        if (ignored(target)) missing.push(`${path.relative(ROOT, file)} -> ${target}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('still keeps the large evaluation reports and local tool state out of the upload', () => {
    expect(ignore).toEqual(expect.arrayContaining(['eval/philip/results', '.env*', '.next']));
  });
});
