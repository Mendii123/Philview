import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

/**
 * `scripts/create-owner.js` -- the only way to make an Owner (Bench, 2026-10-01). Loading it never
 * runs `main()` (guarded by `require.main === module`), so this writes nothing.
 */
const require = createRequire(import.meta.url);
const script = require(join(process.cwd(), 'scripts', 'create-owner.js')) as {
  parseArgs: (argv: string[]) => { apply: boolean; name: string; email: string; forwardTo: string };
  workAddress: (email: string) => string | null;
};
const source = readFileSync(join(process.cwd(), 'scripts', 'create-owner.js'), 'utf8');

describe('create-owner.js', () => {
  it('is a dry run unless --apply is given', () => {
    expect(script.parseArgs(['--name', 'Maria Santos', '--email', 'maria.santos', '--forward-to', 'm@gmail.com'])).toEqual({
      apply: false, name: 'Maria Santos', email: 'maria.santos', forwardTo: 'm@gmail.com',
    });
    expect(script.parseArgs(['--apply']).apply).toBe(true);
    expect(() => script.parseArgs(['--password', 'x'])).toThrow(/Unknown option/);
  });

  it('always makes an @philview.org work address', () => {
    expect(script.workAddress('maria.santos')).toBe('maria.santos@philview.org');
    expect(script.workAddress('Maria.Santos@philview.org')).toBe('maria.santos@philview.org');
    expect(script.workAddress('maria@gmail.com')).toBeNull();
    expect(script.workAddress('a..b')).toBeNull();
    expect(script.workAddress('')).toBeNull();
  });

  it('creates through the shared server path, as role owner, and never prints the password', () => {
    expect(source).toContain("jiti.import(path.join(ROOT, 'src/lib/staffAccountServer.ts'))");
    expect(source).toContain("validateStaffAccountInput({ name: args.name, email, forwardTo: args.forwardTo }, 'owner')");
    expect(source).not.toMatch(/console\.\w+\([^)]*(temporaryPassword|staffCredentials)/);
  });

  it('no route can create an Owner: the role is only ever passed by this script', () => {
    for (const route of [['approve-pending'], ['staff-accounts']]) {
      const code = readFileSync(join(process.cwd(), 'src', 'app', 'api', ...route, 'route.ts'), 'utf8');
      expect(code).not.toMatch(/validateStaffAccountInput\([^)]*['"]owner['"]/);
    }
  });
});
