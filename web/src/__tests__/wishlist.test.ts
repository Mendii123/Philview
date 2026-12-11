import { describe, it, expect, vi } from 'vitest';

// `@/lib/wishlist` pulls in firebaseClient for its Firestore helpers, which calls
// `getAuth()` at module load and throws under vitest. The pure join logic under test
// touches neither -- mocked the same way properties/financial already do it.
vi.mock('@/lib/firebaseClient', () => ({ db: {} }));

import {
  selectWishlistProperties,
  isPropertySaved,
  type WishlistEntry,
} from '@/lib/wishlist';

/**
 * C33 — the saved-id → live-property join.
 *
 * These rules are duplicated verbatim in Android's `util/Wishlist.kt` with **no
 * build-time link between the two**, the same arrangement as `passwordPolicy.ts` and
 * `chatSuggestions.ts`. The tests on each side are the link — change one, change both.
 */

const entry = (propertyId: string, savedAt = ''): WishlistEntry => ({ propertyId, savedAt });
const property = (id: string, name = `Property ${id}`) => ({ id, name });

describe('selectWishlistProperties', () => {
  it('resolves to an empty selection when nothing is saved', () => {
    const selection = selectWishlistProperties([], [property('a')]);

    expect(selection.properties).toEqual([]);
    expect(selection.missingCount).toBe(0);
  });

  it('resolves entries against the live catalog', () => {
    const selection = selectWishlistProperties(
      [entry('a', '2026-09-01T10:00:00Z')],
      [property('a', 'Le Top House'), property('b')]
    );

    expect(selection.properties.map((p) => p.name)).toEqual(['Le Top House']);
    expect(selection.missingCount).toBe(0);
  });

  it('puts the newest save first', () => {
    const selection = selectWishlistProperties(
      [
        entry('a', '2026-09-01T10:00:00Z'),
        entry('c', '2026-09-03T10:00:00Z'),
        entry('b', '2026-09-02T10:00:00Z'),
      ],
      [property('a'), property('b'), property('c')]
    );

    expect(selection.properties.map((p) => p.id)).toEqual(['c', 'b', 'a']);
  });

  it('sorts an undated entry last rather than dropping it', () => {
    const selection = selectWishlistProperties(
      [entry('a'), entry('b', '2026-09-02T10:00:00Z')],
      [property('a'), property('b')]
    );

    expect(selection.properties.map((p) => p.id)).toEqual(['b', 'a']);
    expect(selection.missingCount).toBe(0);
  });

  it('sorts an unparseable savedAt last rather than dropping the save', () => {
    const selection = selectWishlistProperties(
      [entry('a', 'last tuesday'), entry('b', '2026-09-02T10:00:00Z')],
      [property('a'), property('b')]
    );

    expect(selection.properties.map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('orders a plain date like any other timestamp', () => {
    const selection = selectWishlistProperties(
      [entry('a', '2026-09-01'), entry('b', '2026-09-03')],
      [property('a'), property('b')]
    );

    expect(selection.properties.map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('counts a saved property missing from the catalog instead of silently dropping it', () => {
    const selection = selectWishlistProperties(
      [entry('a', '2026-09-01T10:00:00Z'), entry('gone', '2026-09-02T10:00:00Z')],
      [property('a')]
    );

    expect(selection.properties.map((p) => p.id)).toEqual(['a']);
    expect(selection.missingCount).toBe(1);
    // Named, not only counted: the Saved page clears exactly these and never a listed save.
    expect(selection.missingIds).toEqual(['gone']);
  });

  it('does not report a wishlist of only missing properties as empty', () => {
    const selection = selectWishlistProperties([entry('gone', '2026-09-02T10:00:00Z')], []);

    expect(selection.properties).toEqual([]);
    expect(selection.missingCount).toBe(1);
  });

  it('renders a duplicated entry once', () => {
    const selection = selectWishlistProperties(
      [entry('a', '2026-09-01T10:00:00Z'), entry('a', '2026-09-02T10:00:00Z')],
      [property('a')]
    );

    expect(selection.properties).toHaveLength(1);
    expect(selection.missingCount).toBe(0);
  });

  it('ignores a blank property id entirely', () => {
    const selection = selectWishlistProperties(
      [entry(''), entry('a', '2026-09-01T10:00:00Z')],
      [property('a')]
    );

    expect(selection.properties.map((p) => p.id)).toEqual(['a']);
    expect(selection.missingCount).toBe(0);
  });
});

describe('isPropertySaved', () => {
  it('answers the save state', () => {
    const entries = [entry('a'), entry('b')];

    expect(isPropertySaved(entries, 'a')).toBe(true);
    expect(isPropertySaved(entries, 'c')).toBe(false);
  });

  it('never reports a blank id as saved', () => {
    expect(isPropertySaved([entry('')], '')).toBe(false);
    expect(isPropertySaved([], 'a')).toBe(false);
  });
});
