import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOMEPAGE_FEATURED_LIMIT, selectFeaturedProperties } from '@/lib/featuredProperties';

/**
 * QA #2 (Bench, 2026-10-01): the homepage grid shows the newest three AVAILABLE properties that
 * have a viewable 3D model. The model test is injected, exactly as LandingPage passes
 * `hasViewableModel`.
 */
interface Candidate {
  id: string;
  status?: string;
  createdAtMs?: number;
  model?: boolean;
}

const hasModel = (p: Candidate) => p.model === true;
const ids = (list: Candidate[]) => list.map((p) => p.id);

describe('selectFeaturedProperties', () => {
  it('caps at three by default', () => {
    expect(HOMEPAGE_FEATURED_LIMIT).toBe(3);
    const list: Candidate[] = Array.from({ length: 6 }, (_, i) => ({
      id: `p${i}`,
      status: 'Available',
      createdAtMs: 1_000 + i,
      model: true,
    }));
    expect(selectFeaturedProperties(list, hasModel)).toHaveLength(3);
  });

  it('orders newest createdAt first', () => {
    const list: Candidate[] = [
      { id: 'old', status: 'Available', createdAtMs: 100, model: true },
      { id: 'newest', status: 'Available', createdAtMs: 900, model: true },
      { id: 'mid', status: 'Available', createdAtMs: 500, model: true },
      { id: 'oldest', status: 'Available', createdAtMs: 50, model: true },
    ];
    expect(ids(selectFeaturedProperties(list, hasModel))).toEqual(['newest', 'mid', 'old']);
  });

  it('drops anything not Available, and anything with no viewable model', () => {
    const list: Candidate[] = [
      { id: 'reserved', status: 'Reserved', createdAtMs: 900, model: true },
      { id: 'sold', status: 'Sold', createdAtMs: 800, model: true },
      { id: 'no-model', status: 'Available', createdAtMs: 700, model: false },
      { id: 'keep', status: 'Available', createdAtMs: 100, model: true },
    ];
    expect(ids(selectFeaturedProperties(list, hasModel))).toEqual(['keep']);
  });

  it('reads status case-insensitively (Firestore holds both spellings)', () => {
    const list: Candidate[] = [
      { id: 'lower', status: 'available', createdAtMs: 2, model: true },
      { id: 'padded', status: ' AVAILABLE ', createdAtMs: 1, model: true },
      { id: 'missing', createdAtMs: 3, model: true },
    ];
    expect(ids(selectFeaturedProperties(list, hasModel))).toEqual(['lower', 'padded']);
  });

  it('never pads: fewer qualifying properties means fewer cards, and none means an empty list', () => {
    const one: Candidate[] = [
      { id: 'a', status: 'Available', createdAtMs: 1, model: true },
      { id: 'b', status: 'Reserved', createdAtMs: 2, model: true },
    ];
    expect(ids(selectFeaturedProperties(one, hasModel))).toEqual(['a']);
    expect(selectFeaturedProperties([{ id: 'x', status: 'Sold', model: true }], hasModel)).toEqual([]);
    expect(selectFeaturedProperties([], hasModel)).toEqual([]);
  });

  it('a property with no usable createdAt ranks after every dated one, in the order it was given', () => {
    const list: Candidate[] = [
      { id: 'undated-1', status: 'Available', model: true },
      { id: 'dated-old', status: 'Available', createdAtMs: 10, model: true },
      { id: 'undated-2', status: 'Available', createdAtMs: Number.NaN, model: true },
      { id: 'undated-3', status: 'Available', createdAtMs: 0, model: true },
    ];
    expect(ids(selectFeaturedProperties(list, hasModel))).toEqual(['dated-old', 'undated-1', 'undated-2']);
  });

  it('with nothing dated, keeps the incoming (fetchProperties) order', () => {
    const list: Candidate[] = ['c', 'a', 'b', 'd'].map((id) => ({ id, status: 'Available', model: true }));
    expect(ids(selectFeaturedProperties(list, hasModel))).toEqual(['c', 'a', 'b']);
  });

  it('does not mutate its input, and honours an explicit limit', () => {
    const list: Candidate[] = [
      { id: 'a', status: 'Available', createdAtMs: 1, model: true },
      { id: 'b', status: 'Available', createdAtMs: 2, model: true },
    ];
    const before = ids(list);
    expect(ids(selectFeaturedProperties(list, hasModel, 1))).toEqual(['b']);
    expect(selectFeaturedProperties(list, hasModel, 0)).toEqual([]);
    expect(ids(list)).toEqual(before);
  });
});

describe('LandingPage uses it', () => {
  const landing = readFileSync(join(process.cwd(), 'src', 'components', 'LandingPage.tsx'), 'utf8');

  it('selects through the helper with hasViewableModel, and no longer slices six', () => {
    expect(landing).toMatch(/selectFeaturedProperties\(\s*properties,\s*hasViewableModel\s*\)/);
    expect(landing).not.toMatch(/\.slice\(0,\s*6\)/);
  });

  it('never seeds the grid with the fabricated mock catalogue (Q56)', () => {
    expect(landing).not.toMatch(/from '\.\/data\/mockData'/);
    expect(landing).toMatch(/useState<PropertyRecord\[\]>\(\[\]\)/);
  });
});

describe('fetchProperties maps createdAtMs', () => {
  const source = readFileSync(join(process.cwd(), 'src', 'lib', 'properties.ts'), 'utf8');

  it('exposes the document createdAt as epoch milliseconds, undefined when missing', () => {
    expect(source).toMatch(/createdAtMs:\s*createdAtMillis > 0 \? createdAtMillis : undefined/);
  });
});
