import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nameOnSignIn, personNameProblem, typePersonName } from '@/lib/personName';

describe('nameOnSignIn', () => {
  it('keeps the saved name, so a sign-in never undoes a Profile edit', () => {
    expect(nameOnSignIn('Maria Santos', 'demo+client')).toBe('Maria Santos');
  });

  it('uses the fallback only when nothing is saved', () => {
    expect(nameOnSignIn(undefined, 'Juan')).toBe('Juan');
    expect(nameOnSignIn('   ', 'Juan')).toBe('Juan');
    expect(nameOnSignIn(null, 'Juan')).toBe('Juan');
  });

  it('is used by both sign-in paths: password and Google', () => {
    const source = readFileSync(join(process.cwd(), 'src/components/AuthPage.tsx'), 'utf8');
    expect(source.match(/const displayName = nameOnSignIn\(/g)).toHaveLength(2);
  });
});

describe('typePersonName (M14, M15)', () => {
  it('capitalises each word as it is typed', () => {
    expect(typePersonName('juan dela cruz')).toBe('Juan Dela Cruz');
    expect(typePersonName("maria o'neil-santos")).toBe("Maria O'Neil-Santos");
    expect(typePersonName('ma. cristina')).toBe('Ma. Cristina');
    expect(typePersonName('josé peña')).toBe('José Peña');
  });

  it('drops underscores, digits and symbols, and double spaces', () => {
    expect(typePersonName('juan_dela  cruz9!')).toBe('Juandela Cruz');
    expect(typePersonName('  ana')).toBe('Ana');
  });

  it('leaves letters already capitalised alone', () => {
    expect(typePersonName('McDonald')).toBe('McDonald');
  });
});

describe('personNameProblem', () => {
  it('accepts real names and refuses empty or symbol names', () => {
    expect(personNameProblem('Juan Dela Cruz')).toBeNull();
    expect(personNameProblem("O'Neil")).toBeNull();
    expect(personNameProblem('')).toMatch(/enter a name/);
    expect(personNameProblem('juan_cruz')).toMatch(/letters/);
    expect(personNameProblem('juan_cruz')).toMatch(/letters/); // the global regex is reset between calls
    expect(personNameProblem(" .'-")).toMatch(/enter a name/);
  });
});
